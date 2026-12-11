
import os
from openai import OpenAI

from providers.base import BaseAIProvider

class GroqProvider(BaseAIProvider):

    provider_name = "groq"

    def __init__(self, api_key=None):
        self.api_key = api_key or os.getenv("GROQ_API_KEY")

        if not self.api_key:
            raise ValueError("Groq API key is not configured.")

        self.client = OpenAI(
            api_key=self.api_key,
            timeout=30,
            max_retries=0,
            base_url="https://api.groq.com/openai/v1",
        )

    def generate_response(
        self,
        system_prompt,
        messages,
        model="openai/gpt-oss-120b",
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
