
import os
from openai import OpenAI

from providers.base import BaseAIProvider


class NVIDIAProvider(BaseAIProvider):

    provider_name = "nvidia"

    def __init__(self, api_key=None):
        self.api_key = api_key or os.getenv("NVIDIA_API_KEY")

        if not self.api_key:
            raise ValueError("NVIDIA API key is not configured.")

        self.client = OpenAI(
            api_key=self.api_key,
            timeout=30,
            max_retries=0,
            base_url="https://integrate.api.nvidia.com/v1",
        )

    def generate_response(
        self,
        system_prompt,
        messages,
        model="nvidia/nemotron-3-nano-30b-a3b",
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
            extra_body={
                "chat_template_kwargs": {
                    "enable_thinking": False
                }
            },
        )

        return response.choices[0].message.content
