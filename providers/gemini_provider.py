import os
from google import genai
from google.genai import types

from providers.base import BaseAIProvider


class GeminiProvider(BaseAIProvider):

    provider_name = "gemini"

    def __init__(self, api_key=None):
        self.api_key = api_key or os.getenv("GEMINI_API_KEY")

        if not self.api_key:
            raise ValueError("Gemini API key is not configured.")

        self.client = genai.Client(api_key=self.api_key)

    def generate_response(
        self,
        system_prompt,
        messages,
        model="gemini-3.5-flash",
        temperature=0.7,
        max_tokens=500,
    ):

        conversation = []

        for message in messages:
            role = message.get("role", "user")

            if role == "assistant":
                role = "model"

            conversation.append(
                types.Content(
                    role=role,
                    parts=[
                        types.Part.from_text(
                            text=message.get("content", "")
                        )
                    ],
                )
            )

        response = self.client.models.generate_content(
            model=model,
            contents=conversation,
            config=types.GenerateContentConfig(
                system_instruction=system_prompt,
                temperature=temperature,
                max_output_tokens=max_tokens,
                thinking_config=types.ThinkingConfig(
                    thinking_budget=0
                ),
            ),
        )

        return response.text