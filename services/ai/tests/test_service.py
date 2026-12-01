# SPDX-License-Identifier: AGPL-3.0-only
"""Provider failure and data-boundary tests without downloading a model."""

import http.client
import io
import json
import threading
import unittest
from contextlib import redirect_stderr
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from app.policy import PolicyViolation, validate_input
from app.server import create_server
from config.settings import Settings, load_settings
from provider.deepseek import DeepSeekProvider
from provider.fallback import FallbackProvider
from provider.ollama import OllamaProvider, ProviderUnavailable


FACT = {"kind": "quantity", "value": "4 EA", "sourceId": "document-123",
        "asOf": "2026-11-26T00:00:00Z", "verification": "local_verified"}


class FakeProvider:
    def __init__(self, unavailable=False):
        self.unavailable = unavailable
        self.calls = []

    def ready(self):
        return not self.unavailable

    def generate(self, question, facts):
        self.calls.append((question, facts))
        if self.unavailable:
            raise ProviderUnavailable("MODEL_UNAVAILABLE")
        return "4 EA from document-123"


class StubResponse:
    def __init__(self, status, payload=None):
        self.status = status
        self.payload = {} if payload is None else payload

    def read(self, _limit):
        return json.dumps(self.payload).encode("utf-8")


class StubConnection:
    def __init__(self, status, payload=None):
        self.status = status
        self.payload = payload

    def request(self, _method, _path, body=None, headers=None):
        pass

    def getresponse(self):
        return StubResponse(self.status, self.payload)

    def close(self):
        pass


class StubConnectionFactory:
    def __init__(self, statuses):
        self.statuses = list(statuses)
        self.calls = []

    def __call__(self, host, port, timeout=None):
        self.calls.append((host, port, timeout))
        return StubConnection(self.statuses[len(self.calls) - 1])


class ServiceTest(unittest.TestCase):
    def setUp(self):
        self.settings = Settings("ollama", "qwen3:0.6b", "http://ollama:11434",
                                 "A" * 32, port=0)
        self.provider = FakeProvider()
        self.server = create_server(self.settings, self.provider, "127.0.0.1")
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def request(self, path, body=None, token=None):
        headers = {"Content-Type": "application/json"}
        if token is not None:
            headers["X-AI-Internal-Token"] = token
        request = Request(self.base + path, data=None if body is None else json.dumps(body).encode(),
                          headers=headers)
        try:
            with urlopen(request, timeout=2) as response:
                return response.status, json.load(response)
        except HTTPError as error:
            return error.code, json.load(error)

    def test_health_is_independent_of_provider_and_failure_is_bounded(self):
        self.provider.unavailable = True
        self.assertEqual(self.request("/health")[0], 200)
        self.assertEqual(self.request("/ready")[0], 503)
        status, body = self.request("/v1/generate", {"question": "Stock?", "facts": [FACT]},
                                    self.settings.internal_token)
        self.assertEqual((status, body["error"], body["fallback"]),
                         (503, "AI_UNAVAILABLE", "/trace"))

    def test_internal_auth_and_minimized_facts(self):
        payload = {"question": "How much stock?", "facts": [FACT]}
        self.assertEqual(self.request("/v1/generate", payload)[0], 403)
        status, body = self.request("/v1/generate", payload, self.settings.internal_token)
        self.assertEqual((status, body["answer"]), (200, "4 EA from document-123"))
        self.assertEqual(self.provider.calls, [(payload["question"], [FACT])])
        for unsafe in ("user@example.com", "Bearer hidden-secret", "sk-123456789012345"):
            self.assertEqual(self.request("/v1/generate", {"question": unsafe, "facts": [FACT]},
                                          self.settings.internal_token)[0], 422)
        self.assertEqual(len(self.provider.calls), 1)
        self.assertEqual(self.request("/v1/generate", {"question": "Hi", "facts": [FACT],
                                                       "databaseDump": "private"},
                                      self.settings.internal_token)[0], 422)


class ConfigurationTest(unittest.TestCase):
    def test_external_provider_or_unapproved_target_is_rejected(self):
        token = "A" * 32
        with self.assertRaises(ValueError):
            load_settings({"AI_PROVIDER": "external", "AI_INTERNAL_TOKEN": token})
        with self.assertRaises(ValueError):
            load_settings({"AI_PROVIDER": "ollama", "AI_INTERNAL_TOKEN": token,
                           "AI_MODEL_BASE_URL": "http://example.com:11434"})
        with self.assertRaises(ValueError):
            load_settings({"AI_PROVIDER": "ollama", "AI_INTERNAL_TOKEN": token,
                           "AI_MODEL": "qwen3:1b"})
        with self.assertRaises(ValueError):
            load_settings({"AI_PROVIDER": "deepseek", "AI_INTERNAL_TOKEN": token,
                           "AI_API_KEY": "D" * 20, "AI_MODEL": "qwen3:0.6b",
                           "AI_MODEL_BASE_URL": "https://api.deepseek.com"})
        with self.assertRaises(ValueError):
            load_settings({"AI_PROVIDER": "deepseek", "AI_INTERNAL_TOKEN": token,
                           "AI_API_KEY": "D" * 20, "AI_MODEL_BASE_URL": "https://example.com"})
        with self.assertRaises(ValueError):
            load_settings({"AI_PROVIDER": "deepseek", "AI_INTERNAL_TOKEN": token,
                           "AI_MODEL": "deepseek-chat",
                           "AI_MODEL_BASE_URL": "https://api.deepseek.com"})
        settings = load_settings({"AI_PROVIDER": "deepseek", "AI_INTERNAL_TOKEN": token,
                                  "AI_API_KEY": "D" * 20, "AI_MODEL": "deepseek-chat",
                                  "AI_MODEL_BASE_URL": "https://api.deepseek.com"})
        self.assertEqual((settings.provider, settings.model, settings.model_base_url),
                         ("deepseek", "deepseek-chat", "https://api.deepseek.com"))
        self.assertEqual(settings.api_key, "D" * 20)
        with self.assertRaises(PolicyViolation):
            validate_input({"question": "Hi", "facts": [{**FACT, "privateFile": "x"}]})

    def test_transport_failure_does_not_expose_internal_exception(self):
        def broken_connection(*_args, **_kwargs):
            raise OSError("SECRET upstream address")

        provider = OllamaProvider(Settings("ollama", "qwen3:0.6b", "http://ollama:11434",
                                           "A" * 32), broken_connection)
        with self.assertRaisesRegex(ProviderUnavailable, "MODEL_UNAVAILABLE") as error:
            provider.generate("Hi", [FACT])
        self.assertNotIn("SECRET", str(error.exception))

    def test_http_exception_is_bounded(self):
        def broken_connection(*_args, **_kwargs):
            raise http.client.BadStatusLine("SECRET upstream status")

        provider = OllamaProvider(Settings("ollama", "qwen3:0.6b", "http://ollama:11434",
                                           "A" * 32), broken_connection)
        with self.assertRaisesRegex(ProviderUnavailable, "MODEL_UNAVAILABLE") as error:
            provider.generate("Hi", [FACT])
        self.assertNotIn("SECRET", str(error.exception))


class DeepSeekProviderTest(unittest.TestCase):
    def settings(self):
        return Settings("deepseek", "deepseek-chat", "https://api.deepseek.com", "A" * 32,
                        api_key="D" * 20)

    def test_auth_failure_permanently_disables_provider(self):
        factory = StubConnectionFactory([402])
        provider = DeepSeekProvider(self.settings(), factory)
        with self.assertRaisesRegex(ProviderUnavailable, "MODEL_UNAVAILABLE"):
            provider.generate("Stock?", [FACT])
        with self.assertRaisesRegex(ProviderUnavailable, "MODEL_UNAVAILABLE"):
            provider.generate("Stock?", [FACT])
        self.assertEqual(len(factory.calls), 1)
        self.assertFalse(provider.ready())
        self.assertEqual(len(factory.calls), 1)

    def test_rate_limit_trips_circuit_breaker(self):
        factory = StubConnectionFactory([429, 429, 429, 429])
        provider = DeepSeekProvider(self.settings(), factory)
        for _ in range(3):
            with self.assertRaisesRegex(ProviderUnavailable, "MODEL_UNAVAILABLE"):
                provider.generate("Stock?", [FACT])
        self.assertEqual(len(factory.calls), 3)
        with self.assertRaisesRegex(ProviderUnavailable, "MODEL_UNAVAILABLE"):
            provider.generate("Stock?", [FACT])
        self.assertEqual(len(factory.calls), 3)

    def test_http_exception_from_primary_falls_back(self):
        def broken_connection(*_args, **_kwargs):
            raise http.client.BadStatusLine("bad status")

        primary = DeepSeekProvider(self.settings(), broken_connection)
        fallback = FakeProvider()
        stderr = io.StringIO()
        with redirect_stderr(stderr):
            answer = FallbackProvider(primary, fallback).generate("Stock?", [FACT])
        self.assertEqual(answer, "4 EA from document-123")
        self.assertEqual(len(fallback.calls), 1)
        self.assertEqual(stderr.getvalue(), "ai-provider=ollama\n")


class FallbackProviderTest(unittest.TestCase):
    def test_primary_served_logs_deepseek(self):
        primary = FakeProvider()
        fallback = FakeProvider()
        stderr = io.StringIO()
        with redirect_stderr(stderr):
            answer = FallbackProvider(primary, fallback).generate("Stock?", [FACT])
        self.assertEqual(answer, "4 EA from document-123")
        self.assertEqual(fallback.calls, [])
        self.assertEqual(stderr.getvalue(), "ai-provider=deepseek\n")

    def test_fallback_served_logs_ollama(self):
        primary = FakeProvider(unavailable=True)
        fallback = FakeProvider()
        stderr = io.StringIO()
        with redirect_stderr(stderr):
            answer = FallbackProvider(primary, fallback).generate("Stock?", [FACT])
        self.assertEqual(answer, "4 EA from document-123")
        self.assertEqual(len(fallback.calls), 1)
        self.assertEqual(stderr.getvalue(), "ai-provider=ollama\n")

    def test_failed_fallback_logs_nothing(self):
        primary = FakeProvider(unavailable=True)
        fallback = FakeProvider(unavailable=True)
        stderr = io.StringIO()
        with redirect_stderr(stderr):
            with self.assertRaises(ProviderUnavailable):
                FallbackProvider(primary, fallback).generate("Stock?", [FACT])
        self.assertEqual(stderr.getvalue(), "")

    def test_ready_when_only_fallback_ready(self):
        primary = FakeProvider(unavailable=True)
        fallback = FakeProvider()
        self.assertTrue(FallbackProvider(primary, fallback).ready())


if __name__ == "__main__":
    unittest.main()
