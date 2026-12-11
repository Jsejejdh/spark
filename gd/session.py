"""One GD session and its flow.

Two modes:
    join   the student takes part
    watch  the four agents discuss on their own

Phases:
    opening     everyone gives an opening statement in a random order
                (join: the student has a slot somewhere in that order)
    discussion  join:  one agent starts, then each ROUND = student speaks or passes,
                       then AGENTS_PER_ROUND agents react
                watch: a fixed number of agent turns
    conclusion  join:  the student concludes, or passes and Meera concludes
                watch: Meera concludes
    done

step() produces the NEXT agent turn, so the browser shows the GD live.
When it is the student's turn, step() returns nothing and waiting_for_student()
is True until student_turn() is called. Sessions live in memory only.
"""
import random
import secrets
import threading
import time

from . import llm
from .agents import generate_turn, pick_engine
from .floor import pick_next_speaker
from .personas import CONCLUDER_ID, PERSONAS

AGENTS_PER_ROUND = 2
STUDENT = "student"


class GDSession:
    def __init__(self, topic, mode, rounds, student_name="You", participant_count=4, custom_personalities=None):
        self.id = secrets.token_urlsafe(12)
        self.topic = topic
        self.mode = mode                  # "join" or "watch"
        self.rounds = rounds              # join: student rounds; watch: agent turns
        self.round = 0
        self.student_name = student_name
        self.phase = "opening"
        self.agents_left = 0              # agent replies still due in this round
        self.created = time.time()
        self.lock = threading.Lock()
        self.report = None
        self.transcript = []              # list of {"id", "name", "text", "kind", "model"}

        # Random sides; Rohan and Arjun always disagree so there is a real debate.
        rohan = random.choice(["for", "against"])
        stances = {"rohan": rohan, "arjun": "against" if rohan == "for" else "for",
                   "priya": random.choice(["for", "against"]), "meera": "balanced"}
        self.agents = [dict(p, stance=stances[p["id"]]) for p in PERSONAS[:participant_count]]
        for i in range(4, participant_count):
            self.agents.append(dict(id=f"agent{i+1}", name=f"Participant {i+1}", role="Additional participant", color="#9ca3af", model="gemma2:2b", personality="Practical and curious. Offer a fresh perspective.", stance=random.choice(["for", "against", "balanced"])))
        for i, personality in enumerate(custom_personalities or []):
            if personality:
                self.agents[i].update(personality=personality, role="Custom personality")
        self.concluder = CONCLUDER_ID if any(a["id"] == CONCLUDER_ID for a in self.agents) else self.agents[-1]["id"]
        self.failed_providers = set()
        llm.assign(self.agents)

        self.opening_order = [a["id"] for a in self.agents]
        random.shuffle(self.opening_order)
        if mode == "join":
            self.opening_order.insert(random.randint(0, len(self.opening_order)), STUDENT)

    # ------------------------------------------------------------ helpers
    def agent(self, agent_id):
        return next(a for a in self.agents if a["id"] == agent_id)

    def _add(self, speaker_id, name, text, kind, model=None):
        turn = {"id": speaker_id, "name": name, "text": text, "kind": kind, "model": model}
        self.transcript.append(turn)
        return turn

    def _moderator(self, text):
        return self._add("moderator", "Moderator", text, "moderator")

    def _agent_speaks(self, agent_id, kind):
        agent = self.agent(agent_id)
        text, model = generate_turn(self, agent, kind)
        return self._add(agent_id, agent["name"], text, kind, model)

    def _openings_done(self):
        return sum(1 for t in self.transcript if t["kind"] == "opening"
                   or (t["kind"] == "pass" and t.get("phase") == "opening"))

    def waiting_for_student(self):
        if self.mode != "join":
            return False
        if self.phase == "opening":
            return self.opening_order[self._openings_done()] == STUDENT
        if self.phase == "discussion":
            return self.agents_left == 0
        return self.phase == "conclusion"

    def _open_floor(self):
        self.phase = "discussion"
        self.agents_left = 1 if self.mode == "join" else 0  # one agent kicks off, then the student
        return self._moderator("Thank you all. The floor is now open for discussion.")

    def _ask_for_conclusion(self):
        self.phase = "conclusion"
        return self._moderator("Thank you, everyone. Could someone please conclude the discussion?")

    # ------------------------------------------------------------ flow
    def start(self):
        return [self._moderator(
            f"Good morning, everyone. Today's topic is: \"{self.topic}\". "
            "We'll begin with a short opening statement from each of you, then open the floor."
        )]

    def step(self):
        """Generate the next AGENT turn(s). Returns [] when waiting for the student or when done."""
        if self.waiting_for_student() or self.phase == "done":
            return []

        if self.phase == "opening":
            new = [self._agent_speaks(self.opening_order[self._openings_done()], "opening")]
            if self._openings_done() == len(self.opening_order):
                new.append(self._open_floor())
            return new

        if self.phase == "discussion":
            new = [self._agent_speaks(pick_next_speaker(self), "reply")]
            if self.mode == "join":
                self.agents_left -= 1
                if self.agents_left == 0 and self.round >= self.rounds:
                    new.append(self._ask_for_conclusion())
            else:
                self.round += 1
                if self.round >= self.rounds:
                    new.append(self._ask_for_conclusion())
            return new

        if self.phase == "conclusion":  # watch mode only (join waits for the student)
            new = [self._agent_speaks(self.concluder, "conclude")]
            self.phase = "done"
            return new

        return []

    def student_turn(self, text):
        """Record the student's turn (empty text = pass). Returns the new turns."""
        if not self.waiting_for_student():
            raise ValueError("It isn't your turn right now.")

        kind = {"opening": "opening", "discussion": "turn", "conclusion": "conclusion"}[self.phase]
        if text:
            turn = self._add(STUDENT, self.student_name, text, kind)
        else:
            turn = self._add(STUDENT, self.student_name, "(passed)", "pass")
            turn["phase"] = self.phase
        new = [turn]

        if self.phase == "opening":
            if self._openings_done() == len(self.opening_order):
                new.append(self._open_floor())
        elif self.phase == "discussion":
            self.round += 1
            self.agents_left = AGENTS_PER_ROUND
        elif self.phase == "conclusion":
            if not text:
                new.append(self._agent_speaks(self.concluder, "conclude"))
            self.phase = "done"
        return new

    # ------------------------------------------------------------ for the page
    def total_turns(self):
        """Roughly how many spoken turns the whole GD has (for the progress bar)."""
        if self.mode == "watch":
            return len(self.agents) + self.rounds + 1
        return len(self.opening_order) + 1 + self.rounds * (1 + AGENTS_PER_ROUND) + 1

    def status(self):
        return {
            "phase": self.phase,
            "round": self.round,
            "rounds": self.rounds,
            "your_turn": self.waiting_for_student(),
        }

    def public_agents(self):
        out = []
        for a in self.agents:
            engine, model = next(llm.candidates(a, self.failed_providers), ("demo", None))
            out.append({
                "id": a["id"], "name": a["name"], "role": a["role"], "color": a["color"],
                "stance": {"for": "Supports", "against": "Opposes"}.get(a["stance"], "Balanced"),
                "model": f"{engine}: {model}" if engine != "demo" else "demo lines",
            })
        return out


class SessionStore:
    """Keeps sessions in a dict and forgets them after 2 hours."""

    def __init__(self):
        self._sessions = {}
        self._lock = threading.Lock()

    def create(self, **kwargs):
        session = GDSession(**kwargs)
        with self._lock:
            cutoff = time.time() - 2 * 60 * 60
            self._sessions = {k: v for k, v in self._sessions.items() if v.created > cutoff}
            self._sessions[session.id] = session
        return session

    def get(self, session_id):
        with self._lock:
            return self._sessions.get(session_id)


store = SessionStore()
