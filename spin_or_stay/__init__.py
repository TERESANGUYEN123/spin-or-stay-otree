from otree.api import *
import json
import random

doc = """
Spin or Stay: each round, choose between two prize wheels.
Every plain question (sure middle prize vs k% top prize) also appears in three
versions where the same prize (nothing / middle / top) is mixed 50-50 into both
wheels. Linear utility (Herstein-Milnor Axiom 3) predicts the switch point is
the same in all four versions.
"""


class C(BaseConstants):
    NAME_IN_URL = 'spin'
    PLAYERS_PER_GROUP = None
    NUM_ROUNDS = 1
    LEVELS = [10, 20, 30, 40, 50, 60, 70, 80, 90]  # top-prize chance (%) in the plain risky wheel
    CONTEXTS = ['plain', 'nothing', 'middle', 'top']
    THIRD_BLOCK = ['plain', 'nothing']  # versions asked a third time
    PRIZES = {
        'trip': {'name': 'Weekend trip away', 'icon': '✈️'},
        'dinner': {'name': 'Fancy dinner', 'icon': '🍽️'},
    }
    # Sanity checks: 'a' is the wheel the theory says to pick (percent shares).
    CHECKS = [
        dict(id='more-top-chance', theorem='Theorem 4', a=dict(top=60, mid=0, none=40), b=dict(top=40, mid=0, none=60)),
        dict(id='mix-beats-middle', theorem='Theorem 3', a=dict(top=50, mid=50, none=0), b=dict(top=0, mid=100, none=0)),
        dict(id='middle-beats-mix', theorem='Theorem 3', a=dict(top=0, mid=100, none=0), b=dict(top=0, mid=50, none=50)),
        dict(id='top-beats-mix', theorem='Theorem 3', a=dict(top=100, mid=0, none=0), b=dict(top=70, mid=30, none=0)),
    ]


class Subsession(BaseSubsession):
    pass


class Group(BaseGroup):
    pass


class Player(BasePlayer):
    ranking_choice = models.StringField(
        choices=[['trip', 'Weekend trip away'], ['dinner', 'Fancy dinner']],
        label='Which would you rather have?',
    )
    design_json = models.LongStringField(initial='')
    choices_json = models.LongStringField(initial='[]')
    n_done = models.IntegerField(initial=0)
    finished = models.BooleanField(initial=False)


# ---------------- design ----------------
def pair(context, k):
    """Plain pair: SAFE = middle prize for sure, RISKY = k% top prize, rest nothing.
    Mixed versions: 1/2 * (plain wheel) + 1/2 * (same extra prize), for both wheels."""
    safe = dict(top=0, mid=100, none=0)
    risky = dict(top=k, mid=0, none=100 - k)
    if context == 'plain':
        return safe, risky
    extra = {'nothing': 'none', 'middle': 'mid', 'top': 'top'}[context]

    def mix(w):
        out = {g: w[g] / 2 for g in ('top', 'mid', 'none')}
        out[extra] += 50
        return {g: (int(v) if float(v).is_integer() else v) for g, v in out.items()}

    return mix(safe), mix(risky)


def build_trials(rng):
    main = []
    for c in C.CONTEXTS:
        for k in C.LEVELS:
            main.append(dict(context=c, k=k, risky_side1=rng.choice(['left', 'right'])))

    def mk(m, block):
        safe, risky = pair(m['context'], m['k'])
        risky_side = m['risky_side1'] if block == 1 else ('right' if m['risky_side1'] == 'left' else 'left')
        return dict(
            type='main', block=block, context=m['context'], k=m['k'], riskySide=risky_side,
            left=risky if risky_side == 'left' else safe,
            right=safe if risky_side == 'left' else risky,
        )

    def mk_check(ch, block):
        a_left = rng.random() < 0.5
        return dict(
            type='check', block=block, checkId=ch['id'], theorem=ch['theorem'],
            correctSide='left' if a_left else 'right',
            left=ch['a'] if a_left else ch['b'], right=ch['b'] if a_left else ch['a'],
        )

    b1 = [mk(m, 1) for m in main] + [mk_check(C.CHECKS[0], 1), mk_check(C.CHECKS[1], 1)]
    b2 = [mk(m, 2) for m in main] + [mk_check(C.CHECKS[2], 2), mk_check(C.CHECKS[3], 2)]
    # Third block: plain and "+ nothing" again (the baseline and the classic certainty-effect test),
    # sides re-randomised. Total = 38 + 38 + 18 = 94 rounds.
    b3 = []
    for m in main:
        if m['context'] in C.THIRD_BLOCK:
            b3.append(mk(dict(m, risky_side1=rng.choice(['left', 'right'])), 1))
            b3[-1]['block'] = 3
    rng.shuffle(b1)
    rng.shuffle(b2)
    rng.shuffle(b3)
    trials = b1 + b2 + b3
    for i, t in enumerate(trials):
        t['trialNumber'] = i + 1
    return trials


def creating_session(subsession: Subsession):
    for p in subsession.get_players():
        p.design_json = json.dumps(build_trials(random.Random()))


def prizes_for(player: Player):
    top_key = player.field_maybe_none('ranking_choice') or 'trip'
    mid_key = 'dinner' if top_key == 'trip' else 'trip'
    return C.PRIZES[top_key], C.PRIZES[mid_key]


def combined_trials(player: Player):
    """Design + the player's choices, in the format used by the analysis code."""
    design = json.loads(player.design_json or '[]')
    choices = json.loads(player.choices_json or '[]')
    out = []
    for rec in choices:
        t = dict(design[rec['i']])
        t['chosenSide'] = rec['side']
        t['rt'] = rec['rt']
        if t['type'] == 'main':
            t['choseRisky'] = rec['side'] == t['riskySide']
        else:
            t['correct'] = rec['side'] == t['correctSide']
        out.append(t)
    return out


def payload(player: Player):
    top, mid = prizes_for(player)
    return dict(
        participantId=player.participant.code,
        nickname='',
        topPrize=top['name'],
        middlePrize=mid['name'],
        trials=combined_trials(player),
    )


# ---------------- pages ----------------
class Welcome(Page):
    pass


class Ranking(Page):
    form_model = 'player'
    form_fields = ['ranking_choice']

    @staticmethod
    def vars_for_template(player: Player):
        keys = ['trip', 'dinner']
        random.shuffle(keys)
        return dict(cards=[dict(key=k, **C.PRIZES[k]) for k in keys])


class Ready(Page):
    @staticmethod
    def vars_for_template(player: Player):
        top, mid = prizes_for(player)
        return dict(top=top, mid=mid)


class Game(Page):
    @staticmethod
    def js_vars(player: Player):
        top, mid = prizes_for(player)
        return dict(
            trials=json.loads(player.design_json),
            done=player.n_done,
            top=top,
            mid=mid,
        )

    @staticmethod
    def live_method(player: Player, data):
        design = json.loads(player.design_json)
        saved = json.loads(player.choices_json or '[]')
        i = data.get('i')
        side = data.get('side')
        if i == len(saved) and i < len(design) and side in ('left', 'right'):
            saved.append(dict(i=i, side=side, rt=int(data.get('rt') or 0)))
            player.choices_json = json.dumps(saved)
            player.n_done = len(saved)
        return {player.id_in_group: dict(n=len(saved))}

    @staticmethod
    def error_message(player: Player, values):
        if player.n_done < len(json.loads(player.design_json)):
            return 'Please finish all rounds first.'

    @staticmethod
    def before_next_page(player: Player, timeout_happened):
        player.finished = True


class Thanks(Page):
    pass


page_sequence = [Welcome, Ranking, Ready, Game, Thanks]


# ---------------- data export: one row per choice ----------------
def custom_export(players):
    yield [
        'participant_code', 'session_code', 'top_prize', 'middle_prize', 'block', 'trial_number',
        'type', 'context', 'top_chance_plain_pct', 'check_id', 'risky_side', 'chosen_side',
        'chose_risky', 'correct_check', 'rt_ms',
        'left_top_pct', 'left_mid_pct', 'left_none_pct', 'right_top_pct', 'right_mid_pct', 'right_none_pct',
    ]
    for p in players:
        top, mid = prizes_for(p)
        for t in combined_trials(p):
            yield [
                p.participant.code, p.session.code, top['name'], mid['name'], t['block'], t['trialNumber'],
                t['type'], t.get('context', ''), t.get('k', ''), t.get('checkId', ''), t.get('riskySide', ''),
                t['chosenSide'], t.get('choseRisky', ''), t.get('correct', ''), t['rt'],
                t['left']['top'], t['left']['mid'], t['left']['none'],
                t['right']['top'], t['right']['mid'], t['right']['none'],
            ]


# ---------------- results (session "Report" tab in the admin) ----------------
def vars_for_admin_report(subsession: Subsession):
    players = subsession.get_players()
    total = len(json.loads(players[0].design_json)) if players else 94
    finished = [p for p in players if p.n_done >= total]
    return dict(
        data_json=json.dumps([payload(p) for p in finished]),
        n_finished=len(finished),
        n_started=len([p for p in players if p.n_done > 0]),
        n_slots=len(players),
    )
