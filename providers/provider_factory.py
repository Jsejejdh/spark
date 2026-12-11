
from config.provider_config import ProviderConfig
from providers.gemini_provider import GeminiProvider
from providers.openai_provider import OpenAIProvider
from providers.groq_provider import GroqProvider
from providers.nvidia_provider import NVIDIAProvider
from providers.openrouter_provider import OpenRouterProvider

class ProviderFactory:

    def __init__(self):
        self.config = ProviderConfig()

    def create_provider(self, provider_name=None):

        available = self.config.get_available_providers()

        if provider_name is None:
            if not available:
                raise ValueError(
                    "No API provider is configured."
                )
            provider_name = available[0]

        provider_config = self.config.get_provider_config(
            provider_name
        )

        if not provider_config:
            raise ValueError(
                f"Provider '{provider_name}' is not configured."
            )

        if provider_name == "gemini":
            return GeminiProvider(
                api_key=provider_config["api_key"]
            )

        elif provider_name == "openai":
            return OpenAIProvider(
                api_key=provider_config["api_key"]
            )
        elif provider_name == "groq":
            return GroqProvider(
                api_key=provider_config["api_key"]
            )
        elif provider_name == "nvidia":
            return NVIDIAProvider(
                api_key=provider_config["api_key"]
            )
        elif provider_name == "openrouter":
             return OpenRouterProvider(api_key=provider_config["api_key"])
        else:
            raise ValueError(
                f"Unsupported provider: {provider_name}"
            )
