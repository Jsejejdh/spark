"""What an AI participant says on its turn: persona prompt + text clean-up.

Which AI actually answers (Ollama, OpenAI, Groq, ...) is decided in llm.py,
so this file never changes when you swap providers.
"""
import random
import re

from . import llm

# What each kind of turn should do
INSTRUCTIONS = {
    "opening": "Give your OPENING STATEMENT: state your stance on the topic and one main reason, in 2-3 sentences.",
    "reply": "React to the last speaker by name (agree, disagree or build on it), then add ONE new argument or example. 2-3 sentences.",
    "conclude": "The moderator asked for a conclusion. Fairly summarise the main points from both sides in 3-4 sentences.",
}

# Kept so other modules can keep using these names
installed_ollama_models = llm.installed_ollama_models
pick_engine = llm.resolve


# ------------------------------------------------------------------ prompt
def _stance_text(stance):
    return {"for": "You SUPPORT the topic statement.",
            "against": "You OPPOSE the topic statement."}.get(stance, "You see merit on both sides.")


def _build_prompt(session, agent, kind):
    others = [a["name"] for a in session.agents if a["id"] != agent["id"]]
    if session.mode == "join":
        others.append(session.student_name)
    system = (
        f"You are {agent['name']}, a final-year engineering student in a campus placement group discussion in India.\n"
        f"Topic: \"{session.topic}\"\n"
        f"Your personality: {agent['personality']}\n"
        f"Your stance: {_stance_text(agent['stance'])}\n"
        f"The other participants are {', '.join(others)}.\n"
        "Rules: speak only as yourself, in natural spoken English, under 60 words. "
        "Write ONLY your own words: no name label, no quotes, no lists, no stage directions, "
        "and never write lines for other people.\n"
        f"Now: {INSTRUCTIONS[kind]}"
    )
    history = "\n".join(f"{t['name']}: {t['text']}" for t in session.transcript[-10:] if t["kind"] != "pass")
    user = f"The discussion so far:\n{history}\n\nIt is your turn, {agent['name']}. Speak now."
    return system, user


def _clean(text, agent, all_names):
    """Small models sometimes add a name label or write other people's lines; trim that."""
    text = text.replace("*", "").strip().strip('"').strip()
    text = re.sub(rf"^{re.escape(agent['name'])}\s*:\s*", "", text, flags=re.IGNORECASE).strip().strip('"')
    # Cut at the first line where someone else starts speaking
    others = "|".join(re.escape(n) for n in all_names + ["Moderator"])
    text = re.split(rf"\n\s*(?:{others})\s*:", text)[0]
    text = re.sub(r"\s+", " ", text).strip().strip('"').strip()
    # Keep at most 4 sentences
    sentences = re.split(r"(?<=[.!?])\s+", text)
    return " ".join(sentences[:4])


# ------------------------------------------------------------------ demo lines
DEMO_LINES = {
    "opening": {
        "rohan": "I'll be clear from the start: I strongly support this. The practical benefits are already visible, and the sooner we accept it, the better.",
        "priya": "I'd like to look at this through costs and benefits. The evidence so far is mixed, so my view is that it depends heavily on the context.",
        "arjun": "Everyone may agree quickly, but I want to question it. There are risks here that usually get ignored until it's too late.",
        "meera": "I think both sides will have valid points today. I hope we find a practical middle ground rather than just picking a side.",
    },
    "reply": {
        "rohan": ["{prev}, with respect, that's the exception, not the rule. Look at how fast things changed in the last five years.",
                  "But the point is, waiting and debating isn't an option. The ones who adapt early always come out ahead.",
                  "{prev}, I hear you, but the results speak for themselves. Companies that moved early are already ahead."],
        "priya": ["{prev}, I'd push back slightly. Industry surveys show mixed results, so we should be careful about generalising.",
                  "One concrete example: Indian IT firms tried different models, and results depended heavily on the type of work.",
                  "Let's separate short-term and long-term effects, {prev}. In the short term there's disruption; long term, it can pay off."],
        "arjun": ["{prev}, that sounds good on paper, but who bears the cost when it fails? Usually the people with the least say.",
                  "If it's so clearly better, why haven't more organisations fully committed to it? That tells us something.",
                  "{prev}, nobody has mentioned the side effects yet. Even if the main idea works, the hidden costs could cancel it out."],
        "meera": ["I think {prev} and others are closer than it seems. We agree on the goal; we disagree on how fast to get there.",
                  "Maybe it's not either-or. A phased approach could address most of the concerns raised so far.",
                  "Let me connect two points: {prev}'s concern and the long-term benefit can both be true at the same time."],
    },
    "conclude": "To summarise: one side argued the benefits are clear and long-term, while the other raised real concerns about cost, access and side effects. Most of us agreed that a balanced, phased approach makes the most sense.",
}


def _demo_line(session, agent, kind):
    if kind == "opening":
        return DEMO_LINES["opening"].get(agent["id"], "I would like to consider both the benefits and risks of this topic.")
    if kind == "conclude":
        return DEMO_LINES["conclude"]
    prev = next((t["name"] for t in reversed(session.transcript)
                 if t["id"] not in ("moderator", agent["id"]) and t["kind"] != "pass"), "everyone")
    used = {t["text"] for t in session.transcript}
    options = [line.format(prev=prev) for line in DEMO_LINES["reply"].get(agent["id"], DEMO_LINES["reply"]["meera"])]
    return random.choice([o for o in options if o not in used] or options)


# ------------------------------------------------------------------ public
def generate_turn(session, agent, kind):
    """kind: "opening", "reply" or "conclude". Returns (text, engine_label)."""
    system, user = _build_prompt(session, agent, kind)
    for provider, model in llm.candidates(agent, session.failed_providers):
        try:
            raw = llm.chat(provider, model, system, user)
            text = _clean(raw or "", agent, [a["name"] for a in session.agents] + [session.student_name])
            if not text:
                raise ValueError("Empty response")
            agent["provider"] = provider
            return text, f"{provider}: {model}"
        except Exception as exc:
            session.failed_providers.add(provider)
            print(f"GD provider {provider} ({model}) failed: {type(exc).__name__}: {str(exc)[:300]}")
    return _demo_line(session, agent, kind), "demo"
