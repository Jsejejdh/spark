import os
from dotenv import load_dotenv

# Load environment variables from .env
load_dotenv()


class ProviderConfig:

    def __init__(self):
        self.providers = {
            "openai": {
                "api_key": os.getenv("OPENAI_API_KEY"),
                "model": os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
            },
            "groq": {
                "api_key": os.getenv("GROQ_API_KEY"),
                "model": os.getenv("GROQ_MODEL", "openai/gpt-oss-120b"),
            },
            "nvidia": {
                "api_key": os.getenv("NVIDIA_API_KEY"),
                "model": os.getenv(
                    "NVIDIA_MODEL",
                    "nvidia/nemotron-3.5-lightning-30b-a3b"
                ),
            },  
            "openrouter": {
                "api_key": os.getenv("OPENROUTER_API_KEY"),
                "model": os.getenv("OPENROUTER_MODEL", "openrouter/free"),
                },
            "gemini": {
                "api_key": os.getenv("GEMINI_API_KEY")
                or os.getenv("GOOGLE_API_KEY"),
                "model": os.getenv("GEMINI_MODEL", "gemini-3.5-flash"),
            },
        }

        self.local_model = {
            "provider": "ollama",
            "model": os.getenv("OLLAMA_MODEL", "llama3.2"),
            "base_url": os.getenv(
                "OLLAMA_BASE_URL", "http://localhost:11434"
            ),
        }

    def get_available_providers(self):
        """Return providers for which API keys are configured."""

        available = []

        for name, config in self.providers.items():
            if config["api_key"]:
                available.append(name)

        return available

    def get_mode(self):
        """Determine whether SPARK should use API or local mode."""

        if self.get_available_providers():
            return "api"

        return "local"

    def get_provider_config(self, provider_name):
        """Return configuration for a specific API provider."""

        provider = self.providers.get(provider_name)

        if provider and provider["api_key"]:
            return provider

        return None

    def get_local_config(self):
        """Return the local model configuration."""

        return self.local_model

    def get_summary(self):
        """Return safe configuration details without API keys."""

        available = self.get_available_providers()

        return {
            "mode": self.get_mode(),
            "available_providers": available,
            "provider_count": len(available),
            "local_model": self.local_model["model"],
        }
