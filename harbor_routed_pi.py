from __future__ import annotations

import os
from pathlib import Path
from typing import override

from harbor.agents.installed.pi import Pi
from harbor.environments.base import BaseEnvironment
from harbor.models.agent.context import AgentContext

_HARNESS_ROOT = Path(__file__).resolve().parent
_REMOTE_ROUTER_DIR = "/tmp/routed-harness"
_PI_VERSION = "1.8.0"
_NODE_VERSION = "v22.19.0"


def _load_harness_env() -> dict[str, str]:
    env_file = _HARNESS_ROOT / ".env"
    vals: dict[str, str] = {}
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                vals[k.strip()] = v.strip()
    return vals


class PinnedPi(Pi):
    """Stock Harbor Pi agent with fast Node 22 + ~/.nvm/nvm.sh shim for XDG_CONFIG_HOME containers."""

    @staticmethod
    @override
    def name() -> str:
        return "copperline-pinned-pi"

    @override
    async def install(self, environment: BaseEnvironment) -> None:
        await self.ensure_system_dependencies(environment, ("curl",))
        await self.exec_as_agent(
            environment,
            command=(
                "set -euo pipefail; "
                'ARCH=$(uname -m | sed "s/x86_64/x64/;s/aarch64/arm64/"); '
                f'URL="https://nodejs.org/dist/{_NODE_VERSION}/node-{_NODE_VERSION}-linux-${{ARCH}}.tar.gz"; '
                "mkdir -p /usr/local/node \"$HOME/.nvm\"; "
                'curl -fsSL --retry 5 --retry-delay 2 "$URL" | tar -xz -C /usr/local/node --strip-components=1; '
                'echo \'export PATH="/usr/local/node/bin:$PATH"\' > "$HOME/.nvm/nvm.sh"; '
                '. "$HOME/.nvm/nvm.sh"; '
                f"npm install -g --ignore-scripts @earendil-works/pi-coding-agent@{_PI_VERSION}; "
                "pi --version"
            ),
        )

    @override
    async def exec_as_agent(
        self,
        environment: BaseEnvironment,
        command: str,
        env: dict[str, str] | None = None,
        cwd: str | None = None,
        timeout_sec: int | None = None,
    ):
        merged = dict(env or {})
        file_env = _load_harness_env()
        for key in ("GEMINI_API_KEY", "OPENROUTER_API_KEY"):
            val = os.environ.get(key) or file_env.get(key)
            if val and key not in merged:
                merged[key] = val
        if getattr(self, "is_routed", False) and "PI_ROUTER_TRACES_DIR" not in merged:
            merged["PI_ROUTER_TRACES_DIR"] = "/logs/agent/router-traces"
        return await super().exec_as_agent(
            environment, command, env=merged, cwd=cwd, timeout_sec=timeout_sec
        )


class RoutedPi(PinnedPi):
    """Harbor Pi agent with Copperline's cache-aware, policy-governed router extension."""

    is_routed = True

    @staticmethod
    @override
    def name() -> str:
        return "copperline-routed-pi"

    @override
    async def install(self, environment: BaseEnvironment) -> None:
        await super().install(environment)
        await self.exec_as_agent(
            environment,
            command=(
                f"mkdir -p {_REMOTE_ROUTER_DIR}/src /logs/agent/router-traces && "
                f"ln -sfn /logs/agent/router-traces {_REMOTE_ROUTER_DIR}/traces"
            ),
        )
        await environment.upload_dir(
            source_dir=_HARNESS_ROOT / "src",
            target_dir=f"{_REMOTE_ROUTER_DIR}/src",
        )
        await environment.upload_file(
            source_path=_HARNESS_ROOT / "policy.json",
            target_path=f"{_REMOTE_ROUTER_DIR}/policy.json",
        )
        await environment.upload_file(
            source_path=_HARNESS_ROOT / "package.json",
            target_path=f"{_REMOTE_ROUTER_DIR}/package.json",
        )

    @override
    def build_cli_flags(self) -> str:
        base = super().build_cli_flags()
        ext_flag = f"--extension {_REMOTE_ROUTER_DIR}/src/index.ts"
        return f"{base} {ext_flag}".strip() if base else ext_flag
