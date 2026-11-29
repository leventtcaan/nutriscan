"""Static checks of the docker setup (#18). The stack itself is started in CI's docker job and by hand
(docker compose -f infra/docker-compose.yml up --build)."""
import pathlib
import re
import unittest

import yaml

ROOT = pathlib.Path(__file__).resolve().parents[1]
COMPOSE = yaml.safe_load((ROOT / "infra" / "docker-compose.yml").read_text(encoding="utf-8"))
DOCKERFILE = (ROOT / "service" / "Dockerfile").read_text(encoding="utf-8")
PINNED = re.compile(r"^[\w./-]+:v?\d+(\.\d+)+[\w.-]*$")       # e.g. postgres:17.12-alpine, qdrant/qdrant:v1.20.2


class ComposeTest(unittest.TestCase):
    def test_services(self):
        self.assertEqual(set(COMPOSE["services"]), {"api", "postgres", "qdrant"})

    def test_images_are_pinned_to_exact_versions(self):
        images = [s["image"] for s in COMPOSE["services"].values() if "image" in s]
        images.append(re.search(r"^FROM (\S+)", DOCKERFILE, re.M).group(1))
        for image in images:
            with self.subTest(image=image):
                self.assertRegex(image, PINNED)

    def test_databases_listen_on_localhost_only(self):
        for name in ("postgres", "qdrant"):
            for port in COMPOSE["services"][name]["ports"]:
                with self.subTest(name=name, port=port):
                    self.assertTrue(port.startswith("127.0.0.1:"))

    def test_no_secret_in_the_repository(self):
        text = (ROOT / "infra" / "docker-compose.yml").read_text(encoding="utf-8") + DOCKERFILE
        self.assertNotRegex(text, r"(?i)(password|secret|token)\s*[:=]\s*\S")

    def test_schema_is_loaded_from_the_design_package(self):
        volumes = COMPOSE["services"]["postgres"]["volumes"]
        self.assertIn("../docs/tasarim/schema.sql:/docker-entrypoint-initdb.d/01-schema.sql:ro", volumes)

    def test_postgres_health_check_uses_tcp(self):
        # During first start the image runs a socket-only server while schema.sql loads; TCP answers only after that.
        self.assertIn("-h 127.0.0.1", " ".join(COMPOSE["services"]["postgres"]["healthcheck"]["test"]))

    def test_source_revision_reaches_the_image(self):
        self.assertEqual(COMPOSE["services"]["api"]["build"]["args"]["GIT_REVISION"], "${GIT_REVISION:-nogit}")
        self.assertIn("NUTRISCAN_GIT_REVISION", DOCKERFILE)

    def test_api_waits_for_the_database(self):
        self.assertEqual(COMPOSE["services"]["api"]["depends_on"]["postgres"]["condition"], "service_healthy")


class PackageDataTest(unittest.TestCase):
    def test_templates_ship_with_a_non_editable_install(self):
        # The docker image installs the package as a wheel; files not declared as package data are silently dropped.
        # Built from a clean copy so stale build/ files cannot hide an omission.
        import shutil, subprocess, sys, tempfile, zipfile
        templates = {f"nutriscan/explain/templates/{p.name}" for p in (ROOT / "service/nutriscan/explain/templates").glob("*.tr.txt")}
        with tempfile.TemporaryDirectory() as tmp:
            src = pathlib.Path(tmp, "service")
            shutil.copytree(ROOT / "service", src, ignore=shutil.ignore_patterns("build", "*.egg-info", "__pycache__"))
            out = pathlib.Path(tmp, "dist")
            build = f"import setuptools.build_meta as b; b.build_wheel({str(out)!r})"     # PEP 517, what pip and uv call
            subprocess.run([sys.executable, "-c", build], cwd=src, check=True, capture_output=True)
            names = set(zipfile.ZipFile(next(out.glob("nutriscan-*.whl"))).namelist())
        self.assertTrue(templates)
        self.assertLessEqual(templates | {"nutriscan/explain/aciklama.default.toml"}, names)


class ImageTest(unittest.TestCase):
    def test_runs_as_non_root_with_health_check(self):
        self.assertRegex(DOCKERFILE, r"(?m)^USER (?!root)\w+")
        self.assertIn("HEALTHCHECK", DOCKERFILE)
        self.assertIn("/healthz", DOCKERFILE)

    def test_data_dir_is_set_for_the_installed_package(self):
        self.assertIn("NUTRISCAN_DATA_DIR=/app/data", DOCKERFILE)

    def test_build_context_leaves_out_local_and_personal_files(self):
        ignored = (ROOT / ".dockerignore").read_text(encoding="utf-8").split()
        # secrets anywhere in the tree, not only at the root (service/.env, data/x.key)
        for entry in (".git", ".venv", "plan/", "tests/", "**/.env", "**/.env.*", "**/*.pem", "**/*.key"):
            with self.subTest(entry=entry):
                self.assertIn(entry, ignored)


if __name__ == "__main__":
    unittest.main()
