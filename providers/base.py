
from abc import ABC, abstractmethod


class BaseAIProvider(ABC):
    """
    Common interface for all AI providers in SPARK.

    Every provider (OpenAI, Gemini, Anthropic, Local)
    must implement the generate_response method.
    """

    provider_name = "unknown"

    @abstractmethod
    def generate_response(
        self,
        system_prompt: str,
        messages: list,
        model: str,
        temperature: float = 0.7,
        max_tokens: int = 500,
    ) -> str:
        """
        Generate a response using the configured AI provider.

        Parameters:
            system_prompt: Instructions for the agent.
            messages: Conversation history.
            model: Model identifier.
            temperature: Creativity setting.
            max_tokens: Maximum response length.

        Returns:
            Generated response as a string.
        """
        raise NotImplementedError

    def get_provider_name(self) -> str:
        """Return the provider name."""
        return self.provider_name


# What does this code do?
# Code	Purpose
# ABC	Creates a base class for provider implementations
# abstractmethod	Requires subclasses to implement the specified method
# provider_name	Identifies the provider
# generate_response()	Standard interface for generating AI responses
# system_prompt	Defines the agent's role and personality
# messages	Holds conversation context
# model	Specifies which model the provider should use
# temperature	Controls response variation
# max_tokens	Controls maximum output length
# get_provider_name()	Returns provider identity