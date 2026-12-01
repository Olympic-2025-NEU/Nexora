# SPDX-License-Identifier: AGPL-3.0-only
"""Bounded DeepSeek adapter with permanent auth-failure shutdown."""

import http.client
import json
import time

from provider.ollama import CircuitBreaker, ProviderUnavailable

SYSTEM_PROMPT = "Answer only from supplied facts. State gaps. Never invent a source or quantity."


class DeepSeekProvider:
    def __init__(self, settings, connection_factory=http.client.HTTPSConnection,
                 clock=time.monotonic):
        self.settings = settings
        self.connection_factory = connection_factory
        self.breaker = CircuitBreaker(clock=clock)
        self._disabled = False

    def _request(self, path, payload=None):
        if self._disabled:
            raise ProviderUnavailable("MODEL_UNAVAILABLE")
        connection = None
        try:
            connection = self.connection_factory("api.deepseek.com", 443,
                                                 timeout=self.settings.timeout_seconds)
            headers = {"Authorization": "Bearer " + self.settings.api_key,
                       "Content-Type": "application/json"}
            body = None if payload is None else json.dumps(payload, separators=(",", ":")).encode("utf-8")
            connection.request("GET" if body is None else "POST", path, body=body, headers=headers)
            response = connection.getresponse()
            if response.status in (401, 402, 403):
                self._disabled = True
                raise ProviderUnavailable("MODEL_UNAVAILABLE")
            if response.status != 200:
                raise ProviderUnavailable("MODEL_UNAVAILABLE")
            raw = response.read(65537)
            if len(raw) > 65536:
                raise ProviderUnavailable("MODEL_RESPONSE_TOO_LARGE")
            return json.loads(raw)
        except (OSError, TimeoutError, ValueError, json.JSONDecodeError, http.client.HTTPException) as error:
            raise ProviderUnavailable("MODEL_UNAVAILABLE") from error
        finally:
            if connection is not None:
                connection.close()

    def ready(self):
        if self._disabled:
            return False
        try:
            return self.breaker.call(self._ready)
        except ProviderUnavailable:
            return False

    def _ready(self):
        self._request("/user/balance")
        return True

    def generate(self, question, facts):
        if self._disabled:
            raise ProviderUnavailable("MODEL_UNAVAILABLE")
        return self.breaker.call(lambda: self._generate(question, facts))

    def _generate(self, question, facts):
        prompt = json.dumps({"question": question, "facts": facts}, ensure_ascii=False,
                            separators=(",", ":"))
        result = self._request("/chat/completions", {
            "model": self.settings.model,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": prompt},
            ],
            "temperature": 0,
            "max_tokens": self.settings.max_output_tokens,
        })
        try:
            answer = result["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError):
            raise ProviderUnavailable("MODEL_RESPONSE_INVALID")
        if not isinstance(answer, str) or not answer or len(answer) > 4096:
            raise ProviderUnavailable("MODEL_RESPONSE_INVALID")
        return answer
