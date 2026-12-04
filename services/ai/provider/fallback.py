# SPDX-License-Identifier: AGPL-3.0-only
"""Primary/fallback provider with one serving-provider log line per answer."""

import sys

from provider.ollama import ProviderUnavailable


class FallbackProvider:
    def __init__(self, primary, fallback):
        self.primary = primary
        self.fallback = fallback

    def generate(self, question, facts):
        try:
            answer = self.primary.generate(question, facts)
        except ProviderUnavailable:
            answer = self.fallback.generate(question, facts)
            print("ai-provider=ollama", file=sys.stderr)
            return answer
        print("ai-provider=deepseek", file=sys.stderr)
        return answer

    def ready(self):
        try:
            if self.primary.ready():
                return True
        except ProviderUnavailable:
            pass
        try:
            return self.fallback.ready()
        except ProviderUnavailable:
            return False
