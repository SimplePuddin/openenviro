#!/usr/bin/env python3
"""Verify the standalone CLI, repository Skill and local MCP application.

All generated files, package builds, logs and installed-package checks live in a
new directory outside the repository. Runtime child processes deny network; npm
pack/install/audit are deliberately separate package-management operations.
"""
from __future__ import annotations

import argparse
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
import tempfile
import threading
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import time
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "development"))
from task_runner import worker_budget

ACCEPTED_BASE = "605cdbf202bc4d34adc406cd7e6b15ce60fd3fb84d3277ecbdf653dbc888e310"
PACKAGE_NAME = "@simplepuddin/openenviro-connect"
PACKAGE_VERSION = "0.1.0-alpha.9"
PROTOCOL_VERSIONS = ["2026-07-28", "2025-11-25"]
SOURCE_ROOTS = ("packages/connect", "tools/connect", "data/connect", "skills/openenviro", "tools/studios", "data/material")
EXCLUDED_DIRECTORIES = {"node_modules", "dist", "build", "__pycache__"}
TEXT_SUFFIXES = {".mjs", ".js", ".ts", ".json", ".md", ".yaml", ".yml", ".py", ".txt"}
TEXT_NAMES = {"LICENSE", ".gitignore", ".npmignore"}
TOOL_NAMES = sorted([
    "validate_scenario", "inspect_project", "replay_project", "compare_scenarios",
    "generate_report", "export_project", "project_population", "calculate_waste",
    "design_landfill", "simulate_methane", "explain_parameter",
    "calculate_water_balance", "calculate_leachate_loads", "screen_leachate_treatment",
    "calculate_mrf", "estimate_mrf_revenue", "calculate_anaerobic_digestion", "calculate_waste_to_energy",
    "calculate_pyrolysis", "calculate_gasification", "validate_facility_network", "route_thermal_facility", "screen_city_thermal_alternative", "inspect_material_routing", "preview_material_routing", "compare_material_routing", "replay_material_decision",
])
REQUIRED_CASE_IDS = [
    "catalog-schema", "source-models", "source-projects-v1-v7", "source-cli",
    "source-mcp-modern-legacy", "offline-installed-cli", "offline-installed-mcp",
    "installed-esm", "python-model-parity", "skill-structure", "skill-engine",
    "no-implicit-inputs", "runtime-network-denied", "production-dependency-audit",
    "source-freeze", "source-water-models", "offline-installed-water-models", "water-model-python-parity",
    "source-mrf-models", "offline-installed-mrf-models", "mrf-model-python-parity",
    "source-ad-models-v8", "offline-installed-ad-models-v8", "ad-model-python-parity",
    "source-wte-models-v9", "offline-installed-wte-models-v9", "wte-model-python-parity",
    "source-thermal-routing", "offline-installed-thermal-routing",
    "source-city-thermal-alternative", "offline-installed-city-thermal-alternative",
    "source-material-routing", "offline-installed-material-routing",
    "source-material-decision", "offline-installed-material-decision", "browser-decision-cross-interface",
]


class GateFailure(RuntimeError):
    """A required verification stage did not pass."""


def require(condition: Any, message: str) -> None:
    if not condition:
        raise GateFailure(message)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"), parse_constant=lambda value: (_ for _ in ()).throw(GateFailure(f"Invalid JSON number {value}")))


def write_json(path: Path, value: Any) -> None:
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8", newline="\n")


def source_snapshot(root: Path) -> dict[str, Any]:
    """Match installer digest: sorted relative NUL SHA256(canonical LF) LF."""
    files: dict[str, dict[str, Any]] = {}
    for prefix in SOURCE_ROOTS:
        directory = root / prefix
        require(directory.is_dir() and not directory.is_symlink(), f"Source directory missing or linked: {prefix}")
        for parent, directories, names in os.walk(directory, followlinks=False):
            directories[:] = sorted(name for name in directories if name not in EXCLUDED_DIRECTORIES)
            for name in directories:
                require(not (Path(parent) / name).is_symlink(), f"Source directory symlink is unsupported: {name}")
            for name in sorted(names):
                path = Path(parent) / name
                relative = path.relative_to(root).as_posix()
                require(path.is_file() and not path.is_symlink(), f"Source file must be regular: {relative}")
                data = path.read_bytes()
                # Known UTF-8 text uses canonical LF. Other payloads remain in
                # the inventory and hash their actual bytes, matching installer.
                if path.suffix in TEXT_SUFFIXES or name in TEXT_NAMES:
                    data.decode("utf-8")
                    canonical = data.replace(b"\r\n", b"\n")
                else:
                    canonical = data
                files[relative] = {"sha256": sha256(canonical), "rawSha256": sha256(data), "bytes": len(data)}
    require(files, "No Connect sources were found")
    digest_input = "".join(f"{relative}\0{files[relative]['sha256']}\n" for relative in sorted(files)).encode("utf-8")
    return {"sourceDigest": sha256(digest_input), "files": {key: files[key] for key in sorted(files)}, "fileCount": len(files)}


def parse_tap(stdout: str) -> dict[str, Any]:
    values = {}
    for name in ("tests", "pass", "fail", "cancelled", "skipped", "todo"):
        matches = re.findall(rf"^# {name} (\d+)\s*$", stdout, flags=re.MULTILINE)
        require(len(matches) == 1, f"Expected exactly one TAP {name} total")
        values[name] = int(matches[0])
    require(values["tests"] > 0 and values["pass"] == values["tests"], "TAP tests did not all pass")
    require(all(values[name] == 0 for name in ("fail", "cancelled", "skipped", "todo")), "TAP suite contains failures, cancellations, skipped or todo cases")
    text = stdout.replace("\r\n", "\n")
    require(text.startswith("TAP version 13\n") and text.count("TAP version 13\n") == 1,
            "Expected a single Node TAP stream")
    require(re.findall(r"^1\.\.(\d+)[ \t]*$", text, re.M) == [str(values["tests"])],
            "TAP plan is missing or inconsistent")
    require(re.findall(r"^# suites (\d+)$", text, re.M) == ["0"] and
            re.search(r"^# duration_ms [0-9]+(?:\.[0-9]+)?\n?\Z", text, re.M),
            "Truncated or nested TAP stream")
    require(not re.search(r"^\s*(?:not ok\b|Bail out!|ok .* # (?:SKIP|TODO)\b)", text, re.I | re.M),
            "Rejected negative or skipped TAP event")
    rows = re.findall(r"^ok (\d+) - (.+)$", text, re.M)
    require([i for i, _ in rows] == [str(i) for i in range(1, values["tests"]+1)],
            "Missing, duplicated or misnumbered TAP events")
    names = sorted(name for _, name in rows)
    require(len(set(names)) == len(names), "Duplicate test identity")
    identity = sha256(("\n".join(names)+"\n").encode("utf-8"))
    return {"namesSha256": identity, "tests": values["tests"], "passed": values["pass"], "failed": 0, "cancelled": 0, "skipped": 0, "todo": 0}


def failure_excerpt(stdout: str, stderr: str) -> str:
    """Bound terminal diagnostics; original stdout and stderr remain on disk.

    Select early failed TAP cases as well as late failures. Do not let a giant
    assertion diff or ANSI escape sequence overwhelm the install transcript.
    """
    def clean(line: str) -> str:
        line = re.sub(r"[\x00-\x08\x0b-\x1f\x7f-\x9f]", "?", line)
        return line[:220] + (" ..." if len(line) > 220 else "")
    lines = stdout.splitlines()
    starts = [i for i, line in enumerate(lines) if re.match(r"^\s*not ok\b", line)]
    selected = []
    for i in starts[:4]:
        selected.append(clean(lines[i]))
        for line in lines[i + 1:i + 19]:
            if re.match(r"^\s*(?:ok|not ok)\s+\d+\b", line):
                break
            selected.append(clean(line))
            if line.strip() == "...":
                break
    if len(starts) > 4:
        selected.append(f"{len(starts) - 4} additional failing TAP cases; see full logs.")
    if not starts:
        selected.extend(clean(line) for line in lines[-8:])
    if stderr.strip():
        selected.append("stderr (tail):")
        selected.extend(clean(line) for line in stderr.splitlines()[-8:])
    return "\n".join(selected)[:3200]


class Verifier:
    def __init__(self, root: Path, output: Path, browser_dir: Path, serial: bool = False, max_workers: int = 4):
        self.root, self.output, self.browser_dir = root, output, browser_dir
        self.workers = 1 if serial else worker_budget(cap=max_workers)
        self.pair_workers = min(self.workers, 2)
        self.inventory = read_json(Path(__file__).with_name("test-inventory.json"))
        self.event_lock = threading.Lock()
        self.process_lock = threading.RLock()
        self.active = set()
        self.stopping = False
        self.logs = output / "logs"
        self.logs.mkdir()
        self.node = shutil.which("node")
        self.npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
        self.git = shutil.which("git")
        require(self.node and self.npm and self.git, "Node, npm and git are required")
        self.base_env = dict(os.environ)
        # Host proxy spelling can produce npm warnings before its JSON output.
        for key in list(self.base_env):
            if key.upper() in {"NPM_CONFIG_HTTP_PROXY", "NODE_OPTIONS", "NODE_COMPILE_CACHE", "OE_CONNECT_PACKAGE_ROOT", "OPENENVIRO_CONNECT_CLI", "OPENENVIRO_CONNECT_CLI_ENTRY", "OPENENVIRO_CONNECT_MCP_ENTRY"}:
                self.base_env.pop(key)
        self.base_env.update({"NO_COLOR": "1", "npm_config_update_notifier": "false", "npm_config_fund": "false", "PYTHONDONTWRITEBYTECODE": "1"})
        self.runtime_env = dict(self.base_env)
        blocker = root / "tools/connect/deny_net.mjs"
        require(blocker.is_file(), "Runtime network denial preloader is missing")
        self.runtime_env["NODE_OPTIONS"] = "--import=" + blocker.resolve().as_uri()
        self.report: dict[str, Any] = {
            "schemaVersion": "openenviro-connect-verification-v1", "status": "RUNNING",
            "scope": "cli-skill-local-mcp-v1", "startedAtUtc": datetime.now(timezone.utc).isoformat(),
            "source": {"baseCommit": None, "acceptedBase": ACCEPTED_BASE, "sourceDigest": None},
            "suites": {}, "toolNames": [], "requiredCaseIds": [], "package": None,
            "networkDuringRuntime": False, "runtimeNetworkBarrier": "tools/connect/deny_net.mjs",
            "events": [], "errors": [], "parallelGroups": [], "workGroups": [],
        }
        self.current_step = "initialization"
        self.before: dict[str, Any] | None = None
        self.write_report()

    def write_report(self) -> None:
        temporary = self.output / "report.json.tmp"
        write_json(temporary, self.report)
        os.replace(temporary, self.output / "report.json")

    @staticmethod
    def terminate(process):
        if process.poll() is not None:
            return
        try:
            if os.name == "nt":
                subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"],
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=15, check=False)
            else:
                os.killpg(process.pid, signal.SIGKILL)
        except (OSError, subprocess.SubprocessError):
            pass
        if process.poll() is None:
            process.kill()

    def cancel(self):
        with self.process_lock:
            self.stopping = True
            active = list(self.active)
        for process in active:
            self.terminate(process)

    def run(self, name: str, command: list[str | Path], *, cwd: Path | None = None,
            env: dict[str, str] | None = None, input_text: str | None = None,
            expected: tuple[int, ...] = (0,), timeout: int = 180) -> subprocess.CompletedProcess[str]:
        if threading.current_thread() is threading.main_thread():
            self.current_step = name
        args = [str(value) for value in command]
        stdout_path, stderr_path = self.logs / f"{name}.stdout.txt", self.logs / f"{name}.stderr.txt"
        require(not stdout_path.exists() and not stderr_path.exists(), f"Duplicate gate command name: {name}")
        started = time.monotonic()
        options: dict[str, Any] = {"cwd": cwd or self.root, "env": env or self.base_env, "stdin": subprocess.PIPE, "stdout": subprocess.PIPE, "stderr": subprocess.PIPE, "text": True, "encoding": "utf-8", "errors": "replace"}
        if os.name == "nt":
            options["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
        else:
            options["start_new_session"] = True
        with self.process_lock:
            require(not self.stopping, "Verification cancelled")
            process = subprocess.Popen(args, **options)
            self.active.add(process)
        timed_out = False
        try:
            if self.stopping:
                self.terminate(process)
            stdout, stderr = process.communicate(input_text, timeout=timeout)
        except subprocess.TimeoutExpired:
            timed_out = True
            self.terminate(process)
            stdout, stderr = process.communicate(timeout=15)
        except BaseException:
            self.terminate(process)
            process.wait(timeout=15)
            raise
        finally:
            with self.process_lock:
                self.active.discard(process)
        stdout_path.write_text(stdout, encoding="utf-8", newline="\n")
        stderr_path.write_text(stderr, encoding="utf-8", newline="\n")
        event = {"command": name, "returncode": process.returncode, "seconds": round(time.monotonic() - started, 3), "stdout": stdout_path.relative_to(self.output).as_posix(), "stderr": stderr_path.relative_to(self.output).as_posix(), "runtimeNetworkDenied": env is not None and env.get("NODE_OPTIONS") == self.runtime_env["NODE_OPTIONS"]}
        with self.event_lock:
            self.report["events"].append(event)
            self.write_report()
        if timed_out or process.returncode not in expected:
            detail = failure_excerpt(stdout, stderr)
            if detail:
                print(f"CONNECT FAILURE DETAIL [{name}]\n{detail}", flush=True)
            print(f"CONNECT FULL LOGS: {stdout_path} | {stderr_path}", flush=True)
        require(not timed_out, f"{name} exceeded its {timeout}s timeout; logs retained")
        require(process.returncode in expected, f"{name} exited {process.returncode}; see {event['stdout']} and {event['stderr']}")
        return subprocess.CompletedProcess(args, process.returncode, stdout, stderr)

    def passed(self, case_id: str, **evidence: Any) -> None:
        require(case_id in REQUIRED_CASE_IDS and case_id not in self.report["requiredCaseIds"], f"Unexpected or repeated case ID: {case_id}")
        self.report["requiredCaseIds"].append(case_id)
        self.report.setdefault("caseEvidence", {})[case_id] = evidence
        self.write_report()
        print(f"CONNECT {case_id}: PASS", flush=True)

    def group(self, name, keys, execute, limit=None):
        """Submit only a bounded window. Drain running commands on failure, never retry."""
        keys = tuple(keys)
        require(keys and len(keys) == len(set(keys)), "Missing or duplicate group commands")
        workers = min(limit or self.workers, self.workers, len(keys))
        self.current_step = name
        start = time.monotonic()
        pending, results = {}, {}
        iterator = iter(keys)
        try:
            with ThreadPoolExecutor(max_workers=workers) as pool:
                while True:
                    while len(pending) < workers:
                        key = next(iterator, None)
                        if key is None:
                            break
                        pending[pool.submit(execute, key)] = key
                    if not pending:
                        break
                    for future in wait(pending, return_when=FIRST_COMPLETED).done:
                        key = pending.pop(future)
                        try:
                            results[key] = future.result()
                        except BaseException:
                            self.cancel()
                            raise
            require(set(results) == set(keys), "Incomplete command group: " + name)
        finally:
            self.report["workGroups"].append({
                "name": name, "workers": workers, "planned": len(keys),
                "verified": [key for key in keys if key in results],
                "seconds": round(time.monotonic()-start, 3),
                "status": "PASS" if len(results) == len(keys) else "FAIL",
            })
            self.write_report()
        return {key: results[key] for key in keys}

    def node_tests(self, name, files, env):
        # No test-result reuse. Each suite starts with a private empty V8 cache,
        # removed before the next distribution and never included in artifacts.
        with tempfile.TemporaryDirectory(prefix="oe-suite-") as temp:
            isolated = dict(env, TMPDIR=temp, TEMP=temp, TMP=temp)
            if name.endswith(("-cli-tests", "-mcp-tests")):
                isolated["NODE_COMPILE_CACHE"] = str(Path(temp) / "bytecode")
            result = self.run(name, [self.node, "--test", "--test-concurrency=1",
                                    "--test-reporter=tap", *files], env=isolated, timeout=600)
        counts = parse_tap(result.stdout)
        require(self.inventory.get(name) == {k: counts[k] for k in ("tests", "namesSha256")},
                "Test identities or count changed: " + name)
        return counts

    def model_suites(self, prefix, env):
        # Long groups run first. Each Node parent executes one file at a time.
        common = {
            "wte": ["wteModels", "wteProjects"],
            "ad": ["adModels", "adProjects"],
            "mrf": ["mrfModels", "mrfProjects"],
            "water": ["waterModels", "waterProjects"],
            "thermal-routing": ["thermalModels"],
            "city-thermal": ["cityThermalModels"],
            "material-routing": ["materialRoutingModels"],
            "material-decision": ["materialDecisionModels"],
        }
        if prefix == "source":
            common["wte"].append("wteAdapter")
            common = {"project": ["projects", "contracts"], **common, "model": ["models", "audit"]}
        def execute(key):
            return self.node_tests(f"{prefix}-{key}-tests",
                [f"packages/connect/tests/{file}.test.mjs" for file in common[key]], env)
        return self.group(prefix + "-models", common, execute)

    def paired_protocol_tests(self, prefix: str, env: dict[str, str]) -> tuple[dict[str, Any], dict[str, Any]]:
        # Each original suite has a private temp directory and independent CLI/MCP
        # processes. Both read the same immutable source/installed package.
        # No parallel compilation, installation, mutable fixture or audit work.
        start = time.monotonic()
        def execute(kind):
            return self.node_tests(f"{prefix}-{kind}-tests", [f"packages/connect/tests/{kind}.test.mjs"], dict(env))
        try:
            pair = self.group(prefix+"-protocol-pair", ("cli", "mcp"), execute, self.pair_workers)
            cli, mcp = pair["cli"], pair["mcp"]
            require(cli["tests"] == 67 and mcp["tests"] == 43, "Protocol suite inventory changed")
        except BaseException:
            self.current_step = f"{prefix}-protocol-pair"
            raise
        self.report["parallelGroups"].append({"name": prefix, "workers": self.pair_workers,
            "seconds": round(time.monotonic()-start, 3), "cliTests": cli["tests"], "mcpTests": mcp["tests"]})
        self.write_report()
        return cli, mcp

    def initialize(self) -> None:
        self.before = source_snapshot(self.root)
        write_json(self.output / "source-before.json", self.before)
        head = self.run("git-head-before", [self.git, "rev-parse", "HEAD"]).stdout.strip()
        require(re.fullmatch(r"[0-9a-f]{40}|[0-9a-f]{64}", head), "git HEAD is not an exact commit")
        self.report["source"].update(baseCommit=head, sourceDigest=self.before["sourceDigest"], fileCount=self.before["fileCount"])
        node_version = self.run("node-version", [self.node, "--version"]).stdout.strip()
        require(re.fullmatch(r"v\d+\.\d+\.\d+", node_version) and int(node_version[1:].split(".")[0]) >= 24, "Node 24 or newer is required")
        require(sys.version_info >= (3, 11), "Python 3.11 or newer is required")
        self.report["runtime"] = {"node": node_version, "python": sys.version.split()[0], "platform": sys.platform}
        package = read_json(self.root / "packages/connect/package.json")
        require(package["name"] == PACKAGE_NAME and package["version"] == PACKAGE_VERSION, "Unexpected Connect package identity")
        require(package.get("license") == "SEE LICENSE IN LICENSE" and package.get("private") is True, "Unexpected Connect source license metadata")
        self.write_report()

    def runtime_barrier(self) -> None:
        code = r"""
import net from 'node:net'; import tls from 'node:tls'; import http from 'node:http';
import https from 'node:https'; import dns from 'node:dns'; import dgram from 'node:dgram';
const calls=[()=>fetch('https://example.invalid/'),()=>net.connect(9,'127.0.0.1'),()=>tls.connect(9,'127.0.0.1'),()=>http.request('http://example.invalid/'),()=>https.request('https://example.invalid/'),()=>dns.lookup('example.invalid'),()=>dns.promises.lookup('example.invalid'),()=>dgram.createSocket('udp4')];
let passed=0;for(const call of calls){try{await call();throw new Error('Network operation was not denied')}catch(error){if(error.code!=='OPENENVIRO_NETWORK_DENIED')throw error;passed++;}}
console.log(JSON.stringify({status:'PASS',checks:passed,fetchMarker:globalThis.fetch.name}));
"""
        result = json.loads(self.run("runtime-network-probe", [self.node, "--input-type=module", "--eval", code], env=self.runtime_env).stdout)
        require(result["checks"] == 8 and result["fetchMarker"] == "blocked", "Runtime network barrier was not active")
        self.passed("runtime-network-denied", checks=result["checks"], coverage="Node fetch, net, TLS, HTTP(S), DNS callback/promises and UDP; source/installed child suites use the same preloader")

    def source_suites(self) -> None:
        source_env = dict(self.runtime_env)
        source_env["OPENENVIRO_CONNECT_CLI_ENTRY"] = str(self.root / "packages/connect/src/cli.mjs")
        source_env["OPENENVIRO_CONNECT_MCP_ENTRY"] = str(self.root / "packages/connect/src/mcp.mjs")
        groups = self.model_suites("source", source_env)
        models = groups["model"]
        self.passed("source-models", **models)
        water = groups["water"]
        self.passed("source-water-models", **water)
        mrf = groups["mrf"]
        self.passed("source-mrf-models", **mrf)
        ad = groups["ad"]
        self.passed("source-ad-models-v8", **ad)
        wte = groups["wte"]
        self.passed("source-wte-models-v9", **wte)
        thermal = groups["thermal-routing"]
        self.passed("source-thermal-routing", **thermal)
        city_thermal = groups["city-thermal"]
        self.passed("source-city-thermal-alternative", **city_thermal)
        material = groups["material-routing"]
        self.passed("source-material-routing", **material)
        decision = groups["material-decision"]
        self.passed("source-material-decision", **decision)
        projects = groups["project"]
        self.passed("source-projects-v1-v7", **projects)
        self.report["suites"]["unit"] = {"tests": models["tests"] + projects["tests"] + water["tests"] + mrf["tests"] + ad["tests"] + wte["tests"] + thermal["tests"] + city_thermal["tests"] + material["tests"] + decision["tests"], "passed": models["passed"] + projects["passed"] + water["passed"] + mrf["passed"] + ad["passed"] + wte["passed"] + thermal["passed"] + city_thermal["passed"] + material["passed"] + decision["passed"], "failed": 0, "skipped": 0}
        cli, mcp = self.paired_protocol_tests("source", source_env)
        self.report["suites"]["cli"] = {"cases": cli["tests"], "passed": cli["passed"], "failed": 0, "skipped": 0}
        self.passed("source-cli", **cli)
        self.report["suites"]["mcp"] = {"cases": mcp["tests"], "passed": mcp["passed"], "failed": 0, "skipped": 0, "protocolVersions": PROTOCOL_VERSIONS}
        self.passed("source-mcp-modern-legacy", **mcp, protocolVersions=PROTOCOL_VERSIONS)

    def catalog_and_missing(self) -> dict[str, Any]:
        cli = self.root / "packages/connect/src/cli.mjs"
        result = self.run("source-catalog", [self.node, cli, "catalog"], env=self.runtime_env)
        catalog = json.loads(result.stdout)
        require(catalog == read_json(self.root / "docs/schemas/openenviro-tool-catalog-v1.json"), "Generated catalog snapshot differs from executable source")
        names = [tool["name"] for tool in catalog["tools"]]
        require(names == TOOL_NAMES, "Executable tool allowlist is not the required twenty-seven tools")
        output_schema = read_json(self.root / "docs/schemas/openenviro-tool-result-v1.schema.json")
        schema_code = "import{RESULT_SCHEMA}from'./packages/connect/src/facade.mjs';console.log(JSON.stringify(RESULT_SCHEMA));"
        executable_output_schema = json.loads(self.run("source-result-schema", [self.node, "--input-type=module", "--eval", schema_code], env=self.runtime_env).stdout)
        require(executable_output_schema == output_schema, "Common result schema snapshot differs from executable source")
        for tool in catalog["tools"]:
            # Tools may specialize the generic envelope's tool/data properties.
            # The complete specialized schema is already pinned by the catalog
            # equality above; do not replace it with a weaker generic schema.
            require(tool["outputSchema"].get("additionalProperties") is False and tool["outputSchema"].get("required") == output_schema["required"], f"Output envelope drift for {tool['name']}")
            require(tool["inputSchema"].get("additionalProperties") is False, f"Unbounded top-level input for {tool['name']}")
            require(tool["annotations"] == {"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False}, f"Unexpected tool capability for {tool['name']}")
        self.report["toolNames"] = names
        write_json(self.output / "source-catalog.json", catalog)
        self.passed("catalog-schema", tools=len(names), schemas="exact executable catalog and common output schema match repository snapshots")
        probes = ("project_population", "calculate_waste", "design_landfill", "simulate_methane", "calculate_water_balance", "calculate_leachate_loads", "screen_leachate_treatment", "calculate_mrf", "estimate_mrf_revenue", "calculate_anaerobic_digestion", "calculate_waste_to_energy", "calculate_pyrolysis", "calculate_gasification", "validate_facility_network", "route_thermal_facility", "screen_city_thermal_alternative", "inspect_material_routing", "preview_material_routing", "compare_material_routing", "replay_material_decision")
        def probe(tool):
            outcome = self.run(f"missing-{tool}", [self.node, cli, "run", tool, "--input", "-"], env=self.runtime_env, input_text="{}", expected=(2,))
            value = json.loads(outcome.stdout)
            require(value["tool"] == tool and value["status"] == "MISSING_INPUT" and value["data"] is None and value["issues"], f"{tool} fabricated a missing input")
        self.group("missing-inputs", probes, probe)
        self.passed("no-implicit-inputs", models=20, expectedStatus="MISSING_INPUT", numericalResult=None)
        return catalog

    def build_and_install(self, source_catalog: dict[str, Any]) -> Path:
        candidate = self.output / "candidate"
        self.run("build-package", [self.node, self.root / "tools/connect/build.mjs", self.root, candidate], timeout=240)
        require(read_json(candidate / "TOOL_CATALOG.json") == source_catalog, "Built catalog differs from source catalog")
        require((candidate / "LICENSE").read_bytes() == (self.root / "LICENSE").read_bytes(), "Built Connect rights notice differs")
        require(read_json(candidate / "package.json").get("license") == "SEE LICENSE IN LICENSE", "Built Connect license metadata differs")
        tarballs = self.output / "tarballs"
        tarballs.mkdir()
        pack_env = dict(self.base_env)
        pack_env["npm_config_cache"] = str(self.output / "npm-pack-cache")
        result = self.run("npm-pack", [self.npm, "pack", "--json", "--ignore-scripts", "--offline", "--pack-destination", tarballs], cwd=candidate, env=pack_env, timeout=240)
        packed = json.loads(result.stdout)
        require(isinstance(packed, list) and len(packed) == 1, "npm pack did not return one package")
        require(packed[0]["name"] == PACKAGE_NAME and packed[0]["version"] == PACKAGE_VERSION, "Packed application identity mismatch")
        filename = packed[0]["filename"]
        require(Path(filename).name == filename and filename.endswith(".tgz"), "npm pack returned an unsafe filename")
        tarball = tarballs / filename
        require(tarball.is_file() and not tarball.is_symlink(), "Packed tarball is missing")
        self.report["package"] = {"name": PACKAGE_NAME, "version": PACKAGE_VERSION, "sha256": sha256(tarball.read_bytes()), "file": tarball.relative_to(self.output).as_posix(), "bytes": tarball.stat().st_size}
        install = self.output / "installed"
        install.mkdir()
        write_json(install / "package.json", {"name": "openenviro-connect-offline-check", "version": "1.0.0", "private": True, "type": "module"})
        install_env = dict(self.base_env)
        install_env["npm_config_cache"] = str(self.output / "npm-offline-empty-cache")
        require(not Path(install_env["npm_config_cache"]).exists(), "Offline package installation cache was not empty")
        self.run("offline-npm-install", [self.npm, "install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", "--package-lock", tarball], cwd=install, env=install_env, timeout=240)
        installed = install / "node_modules/@simplepuddin/openenviro-connect"
        require(installed.is_dir() and not installed.is_symlink(), "npm did not install a real application package directory")
        require(installed.resolve().is_relative_to(install.resolve()), "Installed package resolves outside the clean installation")
        require(read_json(installed / "TOOL_CATALOG.json") == source_catalog, "Installed catalog differs from source catalog")
        require((installed / "LICENSE").read_bytes() == (self.root / "LICENSE").read_bytes(), "Installed Connect rights notice differs")
        require(read_json(installed / "package.json").get("license") == "SEE LICENSE IN LICENSE", "Installed Connect license metadata differs")
        self.report["installation"] = {"offline": True, "freshCache": True, "ignoreScripts": True, "path": installed.relative_to(self.output).as_posix(), "artifactSha256": self.report["package"]["sha256"]}
        self.write_report()
        return installed

    def installed_suites(self, installed: Path, source_catalog: dict[str, Any]) -> None:
        env = dict(self.runtime_env)
        env["OE_CONNECT_PACKAGE_ROOT"] = str(installed)
        cli, mcp = self.paired_protocol_tests("installed", env)
        self.passed("offline-installed-cli", **cli)
        self.passed("offline-installed-mcp", **mcp, protocolVersions=PROTOCOL_VERSIONS)
        script = r"""
import assert from 'node:assert/strict'; import {realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url'; import {join} from 'node:path';
import {catalog, executeTool} from '@simplepuddin/openenviro-connect';
const resolved=realpathSync(fileURLToPath(import.meta.resolve('@simplepuddin/openenviro-connect')));
assert.equal(resolved,realpathSync(join(process.argv[1],'dist/facade.mjs')));
const result=await executeTool('calculate_waste',{population:100000,wasteRate:1.2});
assert.equal(result.status,'READY');assert.equal(result.data.values.dailyWaste,120);
console.log(JSON.stringify({status:'PASS',resolved,catalog:catalog()}));
"""
        imported = json.loads(self.run("installed-strict-esm", [self.node, "--input-type=module", "--eval", script, installed], cwd=installed.parents[2], env=env).stdout)
        require(imported["catalog"] == source_catalog, "Strict installed ESM import catalog drifted")
        shim = installed.parents[1] / ".bin" / ("openenviro-connect.cmd" if os.name == "nt" else "openenviro-connect")
        require(shim.is_file(), "Installed npm CLI shim is missing")
        shim_version = self.run("installed-cli-shim", [shim, "--version"], cwd=installed.parents[2], env=env).stdout.strip()
        require(shim_version == PACKAGE_VERSION, "Installed CLI shim selected the wrong engine")
        self.passed("installed-esm", checks=2, resolved=imported["resolved"], cliShimVersion=shim_version)
        groups = self.model_suites("installed", env)
        water = groups["water"]
        self.passed("offline-installed-water-models", **water)
        mrf = groups["mrf"]
        self.passed("offline-installed-mrf-models", **mrf)
        ad = groups["ad"]
        self.passed("offline-installed-ad-models-v8", **ad)
        wte = groups["wte"]
        self.passed("offline-installed-wte-models-v9", **wte)
        thermal = groups["thermal-routing"]
        self.passed("offline-installed-thermal-routing", **thermal)
        city_thermal = groups["city-thermal"]
        self.passed("offline-installed-city-thermal-alternative", **city_thermal)
        material = groups["material-routing"]
        self.passed("offline-installed-material-routing", **material)
        decision = groups["material-decision"]
        self.passed("offline-installed-material-decision", **decision)
        count = cli["tests"] + mcp["tests"] + water["tests"] + mrf["tests"] + ad["tests"] + wte["tests"] + thermal["tests"] + city_thermal["tests"] + material["tests"] + decision["tests"] + 2
        self.report["suites"]["installed"] = {"cases": count, "passed": count, "failed": 0, "skipped": 0, "cliCases": cli["tests"], "mcpCases": mcp["tests"], "waterCases": water["tests"], "mrfCases": mrf["tests"], "adCases": ad["tests"], "wteCases": wte["tests"], "thermalCases": thermal["tests"], "cityThermalCases": city_thermal["tests"], "materialRoutingCases": material["tests"], "materialDecisionCases": decision["tests"], "esmAndShimChecks": 2}
        self.write_report()

    def browser_decision(self, installed: Path) -> None:
        # Fresh browser output, not just a repository fixture. The synthetic
        # task and HTML are pinned, so exact bytes must also match the accepted
        # browser record from the preceding native-accepted revision.
        report_file = self.browser_dir / "report.json"
        decision = self.browser_dir / "downloads/openenviro-material-routing.decision.json"
        archive = self.root / "data/material/material-analytic.openenviro"
        fixture = self.root / "data/material/routing-analytic.decision.json"
        for path, maximum in ((report_file, 512 * 1024), (decision, 512 * 1024)):
            require(path.is_file() and not path.is_symlink() and path.resolve().is_relative_to(self.browser_dir) and 0 < path.stat().st_size <= maximum, "Missing or invalid actual browser decision evidence")
        raw = decision.read_bytes()
        digest = sha256(raw)
        expected = {"sha256": digest, "bytes": len(raw), "deltaWet": [-65, 75, 0, -10], "deltaWater": [-19, 24, 0, -5], "application": "NOT_APPLIED"}
        browser = read_json(report_file)
        require(browser.get("status") == "PASS" and browser.get("scope") == "MATERIAL_ROUTING_STANDALONE_FILE_OFFLINE" and browser.get("checks") == 21 and browser.get("labSha256") == "06bcbb5ee7c2a814d1151a1d13e071cc6edd8792fca38bf3266632d54afb11b1" and browser.get("decisionReplay") == expected, "Browser replay report differs from fresh downloaded record")
        require(digest == "1704c587627dd0810251ba424199f05105a7d5134cd1f80110e6d75d2e8317d4" and raw == fixture.read_bytes(), "Synthetic browser decision differs from accepted exact fixture")
        parsed = read_json(decision)
        require(parsed["basis"]["archiveSha256"] == sha256(archive.read_bytes()) and parsed["application"] == "NOT_APPLIED" and parsed["authenticity"] == "NOT_ESTABLISHED" and [row["delta"]["wetMass"] for row in parsed["boundaries"]] == expected["deltaWet"] and [row["delta"]["waterMass"] for row in parsed["boundaries"]] == expected["deltaWater"], "Independent decision oracle mismatch")
        results = []
        for name, entry in (("source", self.root / "packages/connect/src/cli.mjs"), ("installed", installed / "dist/cli.mjs")):
            value = json.loads(self.run(f"browser-decision-{name}-replay", [self.node, entry, "run", "replay_material_decision", "--archive", archive, "--decision", decision], env=self.runtime_env).stdout)
            require(value["status"] == "READY" and value["tool"] == "replay_material_decision" and value["model"]["packageVersion"] == PACKAGE_VERSION and value["data"] == {"verification": "REPLAY_MATCH", "recordSha256": digest, "record": parsed}, "Connect did not independently replay the actual browser download")
            results.append(value)
        require(results[0] == results[1] and decision.read_bytes() == raw, "Source/installed decision replay differs or input changed")
        write_json(self.output / "browser-decision-replay.json", {"status": "PASS", "scope": "ACTUAL_BROWSER_DOWNLOAD_SOURCE_AND_INSTALLED_REPLAY", "browserEvidence": expected, "recordSha256": digest, "archiveSha256": parsed["basis"]["archiveSha256"], "sourceAndInstalled": results[0]})
        self.passed("browser-decision-cross-interface", recordSha256=digest, bytes=len(raw), sourceAndInstalled=True, oracle="PASS", inputUnchanged=True)

    def dependency_audit(self, installed: Path) -> None:
        # Audit runs outside the runtime barrier, against the freshly installed
        # candidate's lock/tree. A missing advisory response is never PASS.
        env = dict(self.base_env)
        env["npm_config_cache"] = str(self.output / "npm-audit-cache")
        result = self.run("candidate-production-audit", [self.npm, "audit", "--omit=dev", "--json", "--audit-level=low"], cwd=installed.parents[2], env=env, timeout=240, expected=(0, 1))
        audit = json.loads(result.stdout)
        write_json(self.output / "production-audit.json", audit)
        require(result.returncode == 0 and "error" not in audit, "Production dependency audit was unavailable or reported vulnerabilities")
        counts = audit.get("metadata", {}).get("vulnerabilities")
        require(isinstance(counts, dict) and counts.get("total") == 0 and all(value == 0 for value in counts.values()), "Production dependency audit is not clean")
        dependencies = audit.get("metadata", {}).get("dependencies", {})
        require(isinstance(dependencies.get("total"), int) and dependencies["total"] > 0, "Production audit did not report an audited dependency tree")
        self.report["dependencyAudit"] = {"status": "PASS", "productionOnly": True, "vulnerabilities": counts, "dependencies": dependencies, "report": "production-audit.json", "runtimeOperation": False}
        self.passed("production-dependency-audit", vulnerabilities=0, dependencies=dependencies["total"])

    def python_parity(self) -> None:
        fixtures = read_json(self.root / "data/connect/model-cases.json")
        require(fixtures.get("schemaVersion") == "openenviro-connect-cases-v1" and fixtures.get("source") == "synthetic-analytic", "Unexpected direct-model fixture contract")
        cases = fixtures["cases"]
        require(19 <= len(cases) <= 64, "Expected bounded, explicit direct-model fixtures")
        # Node 24 can abort while reclaiming WebAssembly code between successive
        # TypeScript workers (nodejs/node#66366). Retain it only for the lifetime
        # of each bounded parity subprocess. All other CLI and MCP invocations
        # use their ordinary runtime, including source and installed CLI tests.
        flags = ["--no-wasm-code-gc"] if self.report["runtime"]["node"].startswith("v24.") else []
        self.report["parityNodeFlags"] = flags
        results = []
        for offset in range(0, len(cases), 16):
            batch = cases[offset:offset + 16]
            jobs = [{"tool": case["tool"], "args": case["args"]} for case in batch]
            result = self.run(f"parity-typescript-{offset // 16 + 1}", [self.node, *flags, self.root / "packages/connect/src/cli.mjs", "batch", "--input", "-"], env=self.runtime_env, input_text=json.dumps(jobs), timeout=240)
            output = json.loads(result.stdout)
            require(output.get("status") == "READY" and len(output["results"]) == len(batch), "Direct-model parity batch did not complete")
            results.extend({"id": case["id"], "tool": case["tool"], "args": case["args"], "typescript": value} for case, value in zip(batch, output["results"]))
        path = self.output / "python-parity-input.json"
        write_json(path, {"schemaVersion": "openenviro-connect-parity-input-v1", "cases": results})
        env = dict(self.base_env)
        env["PYTHONPATH"] = str(self.root / "packages/python/src")
        env["PYTHONSAFEPATH"] = "1"
        self.run("python-model-parity", [sys.executable, self.root / "tools/connect/python_parity.py", "--root", self.root, "--typescript-json", path, "--output", self.output / "python-parity.json"], env=env)
        parity = read_json(self.output / "python-parity.json")
        require(parity["status"] == "PASS" and parity["cases"] == len(cases) and parity["passed"] == len(cases), "Python parity did not cover every direct-model fixture")
        self.report["pythonParity"] = parity
        self.passed("python-model-parity", cases=parity["cases"], scalars=parity["scalars"], unitChecks=parity["unitChecks"])
        water_tools = {"calculate_water_balance", "calculate_leachate_loads", "screen_leachate_treatment"}
        water_rows = [row for row in parity["results"] if row["tool"] in water_tools]
        require({row["tool"] for row in water_rows} == water_tools and len(water_rows) >= 6 and all(row["status"] == "PASS" for row in water_rows), "Water parity did not exercise all three genuine SDK models")
        self.passed("water-model-python-parity", cases=len(water_rows), scalars=sum(row["scalars"] for row in water_rows), tools=sorted(water_tools), report="python-parity.json")
        mrf_tools = {"calculate_mrf", "estimate_mrf_revenue"}
        mrf_rows = [row for row in parity["results"] if row["tool"] in mrf_tools]
        require({row["tool"] for row in mrf_rows} == mrf_tools and len(mrf_rows) >= 4 and all(row["status"] == "PASS" for row in mrf_rows), "MRF parity did not exercise both genuine SDK models")
        self.passed("mrf-model-python-parity", cases=len(mrf_rows), scalars=sum(row["scalars"] for row in mrf_rows), tools=sorted(mrf_tools), report="python-parity.json")
        ad_rows = [row for row in parity["results"] if row["tool"] == "calculate_anaerobic_digestion"]
        require(len(ad_rows) == 3 and all(row["status"] == "PASS" for row in ad_rows), "AD parity must exercise all three original/zero-feed cases")
        self.passed("ad-model-python-parity", cases=len(ad_rows), scalars=sum(row["scalars"] for row in ad_rows), tools=["calculate_anaerobic_digestion"], report="python-parity.json")
        wte_rows = [row for row in parity["results"] if row["tool"] == "calculate_waste_to_energy"]
        require(len(wte_rows) == 6 and all(row["status"] == "PASS" for row in wte_rows), "WtE parity must exercise all six analytical cases")
        self.passed("wte-model-python-parity", cases=len(wte_rows), scalars=sum(row["scalars"] for row in wte_rows), tools=["calculate_waste_to_energy"], report="python-parity.json")

    def skill_structure(self) -> int:
        directory = self.root / "skills/openenviro"
        skill = (directory / "SKILL.md").read_text(encoding="utf-8")
        checks = 0

        def check(condition: Any, message: str) -> None:
            nonlocal checks
            require(condition, message)
            checks += 1

        check(skill.startswith("---\n") or skill.startswith("---\r\n"), "Skill must begin with YAML frontmatter")
        parts = skill.split("---", 2)
        check(len(parts) == 3, "Skill frontmatter closing delimiter is missing")
        fields = {}
        for line in parts[1].splitlines():
            if not line.strip():
                continue
            match = re.fullmatch(r"([a-z][a-z_-]*):[ \t]*(.+)", line)
            check(match is not None, "This authored Skill must use plain single-line frontmatter fields")
            fields[match[1]] = match[2].strip()
        check(set(fields) == {"name", "description"}, "Unexpected Skill frontmatter keys")
        check(fields["name"] == "openenviro", "Skill name must remain openenviro")
        check(1 <= len(fields["description"]) <= 1024 and not re.search(r"[<>]", fields["description"]), "Invalid Skill description")
        check(PACKAGE_NAME in skill and PACKAGE_VERSION in skill, "Skill must pin the exact local package and version")
        for token in ("MISSING_INPUT", "INVALID", "UNSUPPORTED", "OPEN_REFERENCE_DISCREPANCY", "BLOCKED_EXTERNAL_ACCEPTANCE"):
            check(token in skill, f"Skill omitted required result/status guidance: {token}")
        required = ("scripts/openenviro.mjs", "references/tools.md", "references/models.md", "references/projects.md", "agents/openai.yaml")
        for relative in required:
            path = directory / relative
            check(path.is_file() and not path.is_symlink(), f"Skill supporting file is unavailable: {relative}")
        for markdown in sorted(directory.rglob("*.md")):
            check(not markdown.is_symlink(), "Skill reference cannot be a symlink")
            text = markdown.read_text(encoding="utf-8")
            for target in re.findall(r"(?<!!)\[[^\]]*\]\(([^)]+)\)", text):
                if re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", target):
                    check(target.startswith("https://"), "Skill external reference must be HTTPS metadata")
                    continue
                filename, _, anchor = target.partition("#")
                linked = (markdown.parent / filename).resolve() if filename else markdown.resolve()
                check(linked.is_relative_to(directory.resolve()) and linked.is_file(), f"Skill local reference is not portable: {target}")
                if anchor:
                    headings = re.findall(r"^#{1,6}\s+(.+?)\s*#*\s*$", linked.read_text(encoding="utf-8"), flags=re.MULTILINE)
                    anchors = [re.sub(r"[^\w\s-]", "", title.strip().lower()).replace(" ", "-") for title in headings]
                    check(anchor in anchors, f"Skill local reference anchor is missing: {target}")
        interface = (directory / "agents/openai.yaml").read_text(encoding="utf-8")
        check(interface.startswith("interface:\n") or interface.startswith("interface:\r\n"), "Skill interface declaration is missing")
        interface_fields = {}
        for line in interface.splitlines()[1:]:
            if not line.strip():
                continue
            match = re.fullmatch(r'  ([a-z_]+): (".*")', line)
            check(match is not None, "Invalid authored Skill interface YAML")
            interface_fields[match[1]] = json.loads(match[2])
        check(interface_fields.get("display_name") == "OpenEnviro", "Skill interface display name drifted")
        check(25 <= len(interface_fields.get("short_description", "")) <= 64, "Skill short description is out of bounds")
        check("$openenviro" in interface_fields.get("default_prompt", ""), "Skill default prompt does not reference its exact name")
        self.passed("skill-structure", checks=checks, scope="authored frontmatter, portable local references, required result guidance and interface metadata; no client registration")
        return checks

    def skill_engines(self, installed: Path, source_catalog: dict[str, Any], structure_checks: int) -> None:
        checks = 0
        wrong_engine = self.output / "wrong-version-engine.mjs"
        wrong_engine.write_text("if(process.argv[2]!=='--version')throw Error('Mismatched engine executed');process.stdout.write('0.0.0-invalid\\n');\n", encoding="utf-8")
        wrappers = {"source": self.root / "skills/openenviro/scripts/openenviro.mjs", "installed": installed / "skill/scripts/openenviro.mjs"}
        for name, wrapper in wrappers.items():
            version = self.run(f"skill-{name}-version", [self.node, wrapper, "--version"], env=self.runtime_env).stdout.strip()
            require(version == PACKAGE_VERSION, f"{name} Skill wrapper selected the wrong version")
            checks += 1
            catalog = json.loads(self.run(f"skill-{name}-catalog", [self.node, wrapper, "catalog"], env=self.runtime_env).stdout)
            require(catalog == source_catalog, f"{name} Skill wrapper catalog differs from source")
            checks += 1
            actual = json.loads(self.run(f"skill-{name}-ready", [self.node, wrapper, "run", "calculate_waste", "--input", "-"], env=self.runtime_env, input_text='{"population":100000,"wasteRate":1.2,"locale":"tr"}').stdout)
            require(actual["status"] == "READY" and actual["data"]["values"]["dailyWaste"] == 120 and actual["data"]["units"]["values.dailyWaste"] == "metric tonne/day", f"{name} Skill wrapper did not execute the real model")
            checks += 1
            missing = json.loads(self.run(f"skill-{name}-missing", [self.node, wrapper, "run", "design_landfill", "--input", "-"], env=self.runtime_env, input_text="{}", expected=(2,)).stdout)
            require(missing["status"] == "MISSING_INPUT" and missing["data"] is None and len(missing["issues"]) == 8, f"{name} Skill wrapper fabricated missing landfill parameters")
            checks += 1
            water_case = next(case for case in read_json(self.root / "data/connect/model-cases.json")["cases"] if case["id"] == "water-monthly-analytic")
            water = json.loads(self.run(f"skill-{name}-water-ready", [self.node, wrapper, "run", "calculate_water_balance", "--input", "-"], env=self.runtime_env, input_text=json.dumps(water_case["args"])).stdout)
            require(water["status"] == "READY" and water["data"]["values"]["totals"]["collectedM3"] == 40 and water["data"]["units"]["values.totals.collectedM3"] == "m3" and water["data"]["scientificStatus"] == "CONCEPTUAL_NOT_HELP", f"{name} Skill wrapper did not execute the real water model")
            checks += 1
            water_missing_args = json.loads(json.dumps(water_case["args"]))
            del water_missing_args["periods"][0]["surfaces"][0]["precipitationMm"]
            water_missing = json.loads(self.run(f"skill-{name}-water-missing", [self.node, wrapper, "run", "calculate_water_balance", "--input", "-"], env=self.runtime_env, input_text=json.dumps(water_missing_args), expected=(2,)).stdout)
            require(water_missing["status"] == "MISSING_INPUT" and water_missing["data"] is None, f"{name} Skill wrapper supplied an implicit climate assumption")
            checks += 1
            mrf_cases = read_json(self.root / "data/connect/model-cases.json")["cases"]
            mrf_case = next(case for case in mrf_cases if case["id"] == "mrf-two-stage")
            mrf = json.loads(self.run(f"skill-{name}-mrf-ready", [self.node, wrapper, "run", "calculate_mrf", "--input", "-"], env=self.runtime_env, input_text=json.dumps(mrf_case["args"])).stdout)
            require(mrf["status"] == "READY" and abs(mrf["data"]["values"]["totals"]["products"]["wetMass"] - 77.18) < 1e-7 and mrf["data"]["units"]["values.totals.products.wetMass"] == "tonnes/period" and mrf["data"]["scientificStatus"] == "CONCEPTUAL_MRF", f"{name} Skill wrapper did not execute the real MRF model")
            checks += 1
            mrf_missing_args = json.loads(json.dumps(mrf_case["args"]))
            del mrf_missing_args["stages"][0]["products"][0]["allocations"][0]["fraction"]
            missing_mrf = json.loads(self.run(f"skill-{name}-mrf-missing", [self.node, wrapper, "run", "calculate_mrf", "--input", "-"], env=self.runtime_env, input_text=json.dumps(mrf_missing_args), expected=(2,)).stdout)
            require(missing_mrf["status"] == "MISSING_INPUT" and missing_mrf["data"] is None, f"{name} Skill wrapper inferred a component allocation")
            checks += 1
            price_case = next(case for case in mrf_cases if case["id"] == "mrf-potential-revenue")
            priced = json.loads(self.run(f"skill-{name}-mrf-revenue", [self.node, wrapper, "run", "estimate_mrf_revenue", "--input", "-"], env=self.runtime_env, input_text=json.dumps(price_case["args"])).stdout)
            require(priced["status"] == "READY" and abs(priced["data"]["values"]["totals"]["potentialRevenue"] - 2331.8) < 1e-7 and priced["data"]["values"]["currency"] == "USD" and priced["data"]["values"]["priceDate"] == "2026-01-01", f"{name} Skill wrapper changed the explicit price basis")
            checks += 1
            ad_case = next(case for case in mrf_cases if case["id"] == "ad-glucose")
            ad = json.loads(self.run(f"skill-{name}-ad-ready", [self.node, wrapper, "run", "calculate_anaerobic_digestion", "--input", "-"], env=self.runtime_env, input_text=json.dumps(ad_case["args"])).stdout)
            require(ad["status"] == "READY" and abs(ad["data"]["values"]["gas"]["methaneNm3PerDay"] - 336.21) < 1e-7 and ad["data"]["scientificStatus"] == "CONCEPTUAL_STEADY_DAILY_AD", "Skill AD did not execute actual engine")
            checks += 1
            ad_missing_args = json.loads(json.dumps(ad_case["args"]))
            del ad_missing_args["feeds"][0]["conversionFraction"]
            missing_ad = json.loads(self.run(f"skill-{name}-ad-missing", [self.node, wrapper, "run", "calculate_anaerobic_digestion", "--input", "-"], env=self.runtime_env, input_text=json.dumps(ad_missing_args), expected=(2,)).stdout)
            require(missing_ad["status"] == "MISSING_INPUT" and missing_ad["data"] is None, "Skill supplied implicit conversion")
            checks += 1
            ad_archive = self.root / "data/ad/v8-manual.openenviro"
            v8 = json.loads(self.run(f"skill-{name}-v8-replay", [self.node, wrapper, "replay", "--archive", ad_archive], env=self.runtime_env).stdout)
            require(v8["status"] == "READY" and v8["data"]["metadata"]["archiveVersion"] == 8 and v8["data"]["metadata"]["scientificStatus"]["diversionCredit"] == "NOT_MODELED", "Skill V8 replay lost scope")
            checks += 1
            thermal_case = next(case for case in read_json(self.root / "docs/models/thermal-reference-vectors.json")["vectors"] if case["id"] == "pyrolysis-wet-capacity")
            thermal = json.loads(self.run(f"skill-{name}-thermal", [self.node, wrapper, "run", "calculate_pyrolysis", "--input", "-"], env=self.runtime_env, input_text=json.dumps(thermal_case["input"])).stdout)
            require(thermal["status"] == "READY" and thermal["data"]["values"]["throughput"]["processedWetKgPerDay"] == 400 and thermal["data"]["scientificStatus"] == "DECLARED_YIELD_SCREENING", "Skill thermal result differs from declared capacity fixture")
            checks += 1
            destinations = {"bypass": "storage", **{key: "terminal-" + key for key in thermal["data"]["values"]["products"]}}
            routed = json.loads(self.run(f"skill-{name}-thermal-route", [self.node, wrapper, "run", "route_thermal_facility", "--input", "-"], env=self.runtime_env, input_text=json.dumps({"recordText": thermal["data"]["recordText"], "destinations": destinations})).stdout)
            require(routed["status"] == "READY" and abs(routed["data"]["values"]["ledger"]["terminalKgPerDay"] - 1000) < 1e-7 and routed["data"]["values"]["authenticity"] == "NOT_ESTABLISHED", "Skill thermal route did not close its declared daily boundary")
            checks += 1
            city_project = read_json(self.root / "data/projects/synthetic-medium.json")
            for key, value in {"baseYear": 2030, "startYear": 2030, "endYear": 2030, "designYear": 2030, "basePopulation": 10000, "baseWasteRate": 1, "annualPopulationGrowth": 0, "annualWasteRateGrowth": 0, "recyclingFraction": 0.2, "compostFractionOfResidual": 0.5, "compostRejectFraction": 0.25}.items():
                city_project["parameters"][key]["value"] = value
            city_destinations = {"bypass": "disposal", **{key: "other" for key in thermal["data"]["values"]["products"]}}
            city_args = {"project": city_project, "alternative": {"recordText": thermal["data"]["recordText"], "destinations": city_destinations, "residualDestination": "disposal", "terminalDispositions": [{"id": "disposal", "disposition": "DISPOSAL"}, {"id": "other", "disposition": "OTHER_BOUNDARY"}]}}
            city = json.loads(self.run(f"skill-{name}-city-thermal", [self.node, wrapper, "run", "screen_city_thermal_alternative", "--input", "-"], env=self.runtime_env, input_text=json.dumps(city_args)).stdout)
            require(city["status"] == "READY" and abs(city["data"]["values"]["baseline"]["landfillKgPerDay"] - 5000) < 1e-7 and abs(city["data"]["values"]["alternative"]["declaredDisposalKgPerDay"] - 4600) < 1e-7, "Skill city thermal alternative did not preserve the design-day baseline and bypass")
            checks += 1
            city_args["alternative"]["terminalDispositions"][1]["disposition"] = "UNRESOLVED"
            unresolved = json.loads(self.run(f"skill-{name}-city-thermal-unresolved", [self.node, wrapper, "run", "screen_city_thermal_alternative", "--input", "-"], env=self.runtime_env, input_text=json.dumps(city_args)).stdout)
            require(unresolved["status"] == "READY" and unresolved["data"]["values"]["alternative"]["baselineMinusDeclaredDisposalKgPerDay"] is None, "Skill inferred disposal credit for an unresolved terminal")
            checks += 1
            wte_case = next(case for case in mrf_cases if case["id"] == "wte-one-kmol-carbon")
            wte = json.loads(self.run(f"skill-{name}-wte-ready", [self.node, wrapper, "run", "calculate_waste_to_energy", "--input", "-"], env=self.runtime_env, input_text=json.dumps(wte_case["args"])).stdout)
            require(wte["status"] == "READY" and abs(wte["data"]["values"]["combustion"]["rawGas"]["co2KgPerDay"] - 44.01) < 1e-7 and wte["data"]["scientificStatus"] == "CONCEPTUAL_COMPLETE_OXIDATION", "Skill WtE did not execute the original model")
            checks += 1
            wte_missing = json.loads(self.run(f"skill-{name}-wte-missing", [self.node, wrapper, "run", "calculate_waste_to_energy", "--input", "-"], env=self.runtime_env, input_text="{}", expected=(2,)).stdout)
            require(wte_missing["status"] == "MISSING_INPUT" and wte_missing["data"] is None, "Skill fabricated WtE inputs")
            checks += 1
            # A fresh archive is produced by the independent original V9 fixture generator.
            fixtures = self.output / "skill-v9-fixtures"
            if not fixtures.exists():
                self.run("skill-v9-fixture", [self.node, self.root / "tools/projects/wte_project_fixtures.mjs", "generate", fixtures], env=self.runtime_env)
            v9 = json.loads(self.run(f"skill-{name}-v9-replay", [self.node, wrapper, "replay", "--archive", fixtures / "capacity-limited.openenviro"], env=self.runtime_env).stdout)
            require(v9["status"] == "READY" and v9["data"]["metadata"]["archiveVersion"] == 9 and v9["data"]["metadata"]["scientificStatus"]["combinedPlantTotals"] == "NOT_MODELED", "Skill V9 lost separate daily scope")
            checks += 1
            material_archive = self.root / "data/material/material-analytic.openenviro"
            material_plan = self.root / "data/material/routing-analytic.plan.json"
            inspection = json.loads(self.run(f"skill-{name}-material-inspect", [self.node, wrapper, "run", "inspect_material_routing", "--archive", material_archive], env=self.runtime_env).stdout)
            require(inspection["status"] == "READY" and inspection["data"]["status"] == "PLAN_REQUIRED" and not inspection["data"]["planTemplate"]["destinations"], "Skill inferred routing destinations")
            checks += 1
            routed_material = json.loads(self.run(f"skill-{name}-material-preview", [self.node, wrapper, "run", "preview_material_routing", "--archive", material_archive, "--plan", material_plan], env=self.runtime_env).stdout)
            require(routed_material["status"] == "READY" and routed_material["data"]["closure"]["allocated"]["wetMass"] == 100 and routed_material["data"]["closure"]["unresolvedWetMass"] == 10 and routed_material["data"]["application"] == "NOT_APPLIED" and routed_material["data"]["planSha256"] == sha256(material_plan.read_bytes()), "Skill material routing did not reproduce the explicit plan")
            checks += 1
            missing_material = json.loads(self.run(f"skill-{name}-material-missing", [self.node, wrapper, "run", "preview_material_routing", "--archive", material_archive], env=self.runtime_env, expected=(2,)).stdout)
            require(missing_material["status"] == "MISSING_INPUT" and missing_material["data"] is None, "Skill fabricated a routing plan")
            checks += 1
            decision_file = self.root / "data/material/routing-analytic.decision.json"
            replayed = json.loads(self.run(f"skill-{name}-material-decision", [self.node, wrapper, "run", "replay_material_decision", "--archive", material_archive, "--decision", decision_file], env=self.runtime_env).stdout)
            require(replayed["status"] == "READY" and replayed["data"]["verification"] == "REPLAY_MATCH" and replayed["data"]["recordSha256"] == sha256(decision_file.read_bytes()) and replayed["data"]["record"] == read_json(decision_file), "Skill did not replay the exact browser decision")
            checks += 1
            for scenario, configured, expected in (("wrong-version", wrong_engine, 4), ("unavailable", self.output / "no-such-engine.mjs", 4), ("relative", Path("relative-engine.mjs"), 5)):
                env = dict(self.runtime_env)
                env["OPENENVIRO_CONNECT_CLI"] = str(configured)
                outcome = self.run(f"skill-{name}-{scenario}", [self.node, wrapper, "run", "calculate_waste", "--input", "-"], env=env, input_text='{"population":100000,"wasteRate":1.2}', expected=(expected,))
                require(not outcome.stdout.strip(), f"{name} Skill wrapper returned a result without a matching local engine")
                checks += 1
        total = checks + structure_checks
        self.report["suites"]["skill"] = {"checks": total, "passed": total, "failed": 0, "skipped": 0, "structureChecks": structure_checks, "engineCases": checks, "registration": "REPOSITORY_PACKAGE_ONLY"}
        self.passed("skill-engine", sourceAndInstalledCases=checks, packageVersion=PACKAGE_VERSION)

    def freeze(self) -> None:
        after = source_snapshot(self.root)
        write_json(self.output / "source-after.json", after)
        head = self.run("git-head-after", [self.git, "rev-parse", "HEAD"]).stdout.strip()
        unchanged = self.before is not None and self.before == after and head == self.report["source"]["baseCommit"]
        self.report["source"]["freeze"] = {"unchanged": unchanged, "beforeDigest": self.before["sourceDigest"] if self.before else None, "afterDigest": after["sourceDigest"], "headAfter": head, "rawBytesAlsoChecked": True}
        if not unchanged:
            before_files = (self.before or {}).get("files", {})
            self.report["source"]["changedFiles"] = [path for path in sorted(set(before_files) | set(after["files"])) if before_files.get(path) != after["files"].get(path)]
        require(unchanged, "Connect source tree or git HEAD changed during acceptance")
        self.passed("source-freeze", fileCount=after["fileCount"], sourceDigest=after["sourceDigest"])

    def verify(self) -> None:
        self.initialize()
        self.runtime_barrier()
        self.source_suites()
        catalog = self.catalog_and_missing()
        installed = self.build_and_install(catalog)
        self.installed_suites(installed, catalog)
        self.browser_decision(installed)
        self.python_parity()
        checks = self.skill_structure()
        self.skill_engines(installed, catalog, checks)
        self.dependency_audit(installed)
        self.freeze()
        require(set(self.report["requiredCaseIds"]) == set(REQUIRED_CASE_IDS), "Required gate case coverage is incomplete")
        require(set(self.report["suites"]) == {"unit", "cli", "mcp", "installed", "skill"}, "Standalone application suite coverage is incomplete")
        executed = [row["command"] for row in self.report["events"] if row["command"].endswith("-tests")]
        require(sorted(executed) == sorted(self.inventory), "Some pinned Node suites did not run exactly once")
        self.report["requiredCaseIds"] = REQUIRED_CASE_IDS
        self.report["status"] = "PASS"
        self.report["completedAtUtc"] = datetime.now(timezone.utc).isoformat()
        self.write_report()
        print(json.dumps({"status": "PASS", "report": str(self.output / "report.json"), "suites": self.report["suites"], "sourceDigest": self.report["source"]["sourceDigest"]}), flush=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--browser-dir", type=Path, required=True, help="Fresh material studio browser evidence directory")
    parser.add_argument("--serial", action="store_true", help="Run every command group with one worker")
    parser.add_argument("--max-workers", type=int, choices=range(1, 5), default=4,
                        help="Lower the automatic concurrency ceiling for shared hosts")
    options = parser.parse_args()
    root = options.root.resolve(strict=True)
    output = options.output.absolute()
    require(not output.is_symlink(), "Verification output cannot be a symlink")
    output = output.resolve()
    require(not output.is_relative_to(root), "Verification output must be outside the source repository")
    if output.exists():
        require(output.is_dir() and not any(output.iterdir()), "Verification output must be empty")
    else:
        output.mkdir(parents=True)
    verifier = None
    try:
        browser_dir = options.browser_dir.resolve(strict=True)
        require(browser_dir.is_dir() and not browser_dir.is_relative_to(root) and not browser_dir.is_relative_to(output), "Browser evidence must be a separate directory outside the repository")
        verifier = Verifier(root, output, browser_dir, serial=options.serial, max_workers=options.max_workers)
        if os.name != "nt":
            signal.signal(signal.SIGTERM, lambda *_: verifier.cancel())
        verifier.verify()
        return 0
    except Exception as error:
        if verifier:
            verifier.report["status"] = "FAIL"
            verifier.report["errors"].append({"step": verifier.current_step, "type": type(error).__name__, "message": str(error)})
            verifier.report["completedAtUtc"] = datetime.now(timezone.utc).isoformat()
            try:
                after = source_snapshot(root)
                write_json(output / "source-after-failure.json", after)
                verifier.report["source"]["digestAfterFailure"] = after["sourceDigest"]
            except Exception as snapshot_error:
                verifier.report["errors"].append({"step": "source-snapshot-after-failure", "type": type(snapshot_error).__name__, "message": str(snapshot_error)})
            verifier.write_report()
        else:
            write_json(output / "report.json", {"schemaVersion": "openenviro-connect-verification-v1", "status": "FAIL", "scope": "cli-skill-local-mcp-v1", "errors": [{"step": "initialization", "type": type(error).__name__, "message": str(error)}]})
        print(f"CONNECT FAIL: {error}; report: {output / 'report.json'}", file=sys.stderr, flush=True)
        return 1


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (GateFailure, OSError) as error:
        print(f"CONNECT FAIL: {error}", file=sys.stderr)
        raise SystemExit(1)
