
import os
from openai import OpenAI

from providers.base import BaseAIProvider


class OpenAIProvider(BaseAIProvider):

    provider_name = "openai"

    def __init__(self, api_key=None):
        self.api_key = api_key or os.getenv("OPENAI_API_KEY")

        if not self.api_key:
            raise ValueError("OpenAI API key is not configured.")

        self.client = OpenAI(api_key=self.api_key, timeout=30, max_retries=0)

    def generate_response(
        self,
        system_prompt,
        messages,
        model="gpt-4o-mini",
        temperature=0.7,
        max_tokens=500,
    ):
        response = self.client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system_prompt},
                *messages,
            ],
            temperature=temperature,
            max_tokens=max_tokens,
        )

        return response.choices[0].message.content
