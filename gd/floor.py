"""Floor manager: chooses who speaks next in the open discussion.

Simple rules, like a real GD:
  1. Nobody speaks twice in a row.
  2. If the last speaker named someone, that person answers first.
  3. Otherwise, whoever has waited longest gets the floor (ties broken randomly).
"""
import random
import re


def pick_next_speaker(session):
    last = session.transcript[-1] if session.transcript else None
    last_text = last["text"].lower() if last else ""
    spoken = [t["id"] for t in session.transcript]

    candidates = [a for a in session.agents if not (last and a["id"] == last["id"])]

    def priority(agent):
        named = bool(re.search(rf"\b{re.escape(agent['name'].lower())}\b", last_text))
        last_spoke_at = max((i for i, s in enumerate(spoken) if s == agent["id"]), default=-1)
        return (not named, last_spoke_at, random.random())

    return min(candidates, key=priority)["id"]
