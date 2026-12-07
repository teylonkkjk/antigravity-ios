import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from server import create_app


class TestAntigravityBridge(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.ws = self.root / "demo-project"
        self.ws.mkdir(parents=True, exist_ok=True)
        (self.ws / "README.md").write_text("# Demo Project\nHello Antigravity", encoding="utf-8")
        (self.ws / "src").mkdir()
        (self.ws / "src" / "app.ts").write_text("export const x = 42;\n", encoding="utf-8")

        self.config = {
            "port": 8787,
            "pin": "123456",
            "workspace_root": str(self.root),
            "gemini_api_key": "",
        }
        self.app = create_app(self.config)
        self.client = self.app.test_client()
        self.headers = {"X-Antigravity-Pin": "123456"}

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_requires_pin(self) -> None:
        resp = self.client.get("/api/health")
        self.assertEqual(resp.status_code, 401)

        bad = self.client.get("/api/health", headers={"X-Antigravity-Pin": "000000"})
        self.assertEqual(bad.status_code, 401)

    def test_health_and_workspaces(self) -> None:
        resp = self.client.get("/api/health", headers=self.headers)
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data["workspaceCount"], 1)

        ws_resp = self.client.get("/api/workspaces", headers=self.headers)
        self.assertEqual(ws_resp.status_code, 200)
        ws_list = ws_resp.get_json()["workspaces"]
        self.assertEqual(len(ws_list), 1)
        self.assertEqual(ws_list[0]["name"], "demo-project")

    def test_files_search_and_read(self) -> None:
        resp = self.client.get("/api/files?workspace=demo-project&q=app", headers=self.headers)
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.get_json()["files"], ["src/app.ts"])

        read_resp = self.client.get(
            "/api/file?workspace=demo-project&path=src/app.ts", headers=self.headers
        )
        self.assertEqual(read_resp.status_code, 200)
        self.assertIn("42", read_resp.get_json()["content"])

    def test_blocks_path_traversal(self) -> None:
        resp = self.client.get(
            "/api/file?workspace=demo-project&path=../../Windows/win.ini", headers=self.headers
        )
        self.assertEqual(resp.status_code, 403)

    def test_shell_execution(self) -> None:
        resp = self.client.post(
            "/api/shell",
            headers=self.headers,
            json={"workspace": "demo-project", "command": "Write-Output 'bridge-ok'"},
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data["exitCode"], 0)
        self.assertIn("bridge-ok", data["stdout"])


if __name__ == "__main__":
    unittest.main()
