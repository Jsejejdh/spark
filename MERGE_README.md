# SPARK merged project

Extract into a NEW directory. Copy your private .env from the existing project locally (never upload it). See .env.example for supported settings. Old GD_PROVIDER and GD_MODEL settings are ignored by the new automatic routing. Run `docker compose up -d --build` from Windows PowerShell in the extracted directory. Stop the old Compose service first to avoid the same container name and port conflict. Visit http://localhost:5000/gd/.

Lite: four default participants. Advanced: expand settings, choose 2–8 AI participants and optionally customize personality prompts. Providers are assigned in round-robin order from configured keys. If a provider fails or returns empty text, it is excluded for the rest of that session; other cloud providers are tried before Ollama. If all fail, existing demo lines are clearly labeled. Ollama must run on the host with at least one installed model and be reachable from Docker. No model weights are bundled. OpenAI may incur charges; only configure providers you want to use. OpenRouter free routing may choose different underlying models. Video resume workflow retains its existing OpenAI/fallback behavior.

Verification: Python compilation, JS syntax check, mocked routing/session tests. Live API calls, Docker build and browser/microphone testing not performed in the merge environment. Run `docker compose exec web python -m unittest discover -s tests -v` after building.

Update: the video resume module is now the Phase 2 version; see CHANGES.md.
