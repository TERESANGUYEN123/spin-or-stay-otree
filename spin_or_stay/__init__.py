from otree.api import *
import json
import math
import random

doc = """
Spin or Stay (adaptive version).
Each round: choose between two prize wheels.

Plain question: AirPods for sure vs k% chance of the TV (otherwise nothing).
Mixed question: both wheels are mixed with the same third prize X
(nothing / AirPods / TV): keep the plain wheel alpha% of the time, get X the
rest of the time. Linear utility (Herstein-Milnor) predicts the choice does not
change for ANY alpha, so the switch point is the same in every version.

Adaptive procedure (100 rounds per player):
 1. Two interleaved staircases on the plain question find the switch point,
    then two confirm questions just below / just above it.
 2. All 27 mixed versions (alpha = 10..90%, X = nothing / AirPods / TV) are
    asked at the two "edge" chances just below and just above that switch point.
 3. Where a choice flips, the next chance in the same direction is asked
    (zoom, max 2 per version, max 15 in total) to measure how far it moved.
 4. Repeats of earlier questions (noise baseline) and 4 sanity checks.
All questions after stage 1 are shuffled together.
"""


class C(BaseConstants):
    NAME_IN_URL = 'spin'
    PLAYERS_PER_GROUP = None
    NUM_ROUNDS = 1
    N_TRIALS = 100
    LEVELS = [10, 20, 30, 40, 50, 60, 70, 80, 90]  # chance (%) of the top prize in the plain risky wheel
    CUTS = [5, 15, 25, 35, 45, 55, 65, 75, 85, 95]  # possible switch points (between two levels)
    ALPHAS = [10, 20, 30, 40, 50, 60, 70, 80, 90]  # % of the time the plain wheel is kept
    MIXES = ['nothing', 'middle', 'top']  # what is mixed into both wheels
    ZOOM_BUDGET = 15
    ZOOM_PER_VERSION = 2
    STAIR_MAX = 5
    PRIZES = {
        'tv': {'name': '65" 4K TV', 'icon': '📺'},
        'airpods': {'name': 'AirPods Pro', 'icon': '🎧'},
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
        choices=[['tv', C.PRIZES['tv']['name']], ['airpods', C.PRIZES['airpods']['name']]],
        label='Which would you rather have?',
    )
    state_json = models.LongStringField(initial='')
    history_json = models.LongStringField(initial='[]')
    pending_json = models.LongStringField(initial='')
    n_done = models.IntegerField(initial=0)
    switch_point = models.FloatField()
    finished = models.BooleanField(initial=False)


# =====================================================================
# Adaptive engine (pure functions on a state dict + answer history)
# =====================================================================
def wheels(alpha, mix, k):
    """Plain pair: SAFE = middle prize for sure, RISKY = k% top prize, rest nothing.
    Mixed: alpha% plain wheel + (100-alpha)% prize X, applied to both wheels."""
    safe = dict(top=0, mid=100, none=0)
    risky = dict(top=k, mid=0, none=100 - k)
    if mix == 'plain':
        return safe, risky
    extra = {'nothing': 'none', 'middle': 'mid', 'top': 'top'}[mix]

    def m(w):
        out = {g: w[g] * alpha // 100 for g in ('top', 'mid', 'none')}  # exact: alpha, k are multiples of 10
        out[extra] += 100 - alpha
        return out

    return m(safe), m(risky)


def make_main(rng, stage, alpha, mix, li, edge=''):
    k = C.LEVELS[li]
    safe, risky = wheels(alpha, mix, k)
    risky_side = rng.choice(['left', 'right'])
    return dict(
        type='main', stage=stage, alpha=alpha, mix=mix, k=k, li=li, edge=edge,
        riskySide=risky_side,
        left=risky if risky_side == 'left' else safe,
        right=safe if risky_side == 'left' else risky,
    )


def make_check(rng, idx):
    ch = C.CHECKS[idx]
    a_left = rng.random() < 0.5
    return dict(
        type='check', stage='check', checkId=ch['id'], theorem=ch['theorem'],
        correctSide='left' if a_left else 'right',
        left=ch['a'] if a_left else ch['b'], right=ch['b'] if a_left else ch['a'],
    )


def new_state(rng):
    return dict(
        phase='stair',
        stairs=dict(
            A=dict(lo=0, hi=len(C.CUTS) - 1, n=0, first=4),
            B=dict(lo=0, hi=len(C.CUTS) - 1, n=0, first=rng.choice([3, 5])),
        ),
        turn='A', cut=None, confirm=[], queue=[], zoom_used=0, zooms={}, repeated=[],
    )


def stair_done(s):
    return s['lo'] >= s['hi'] or s['n'] >= C.STAIR_MAX


def stair_level(s):
    if s['n'] == 0 and s['lo'] <= s['first'] <= s['hi'] - 1:
        return s['first']
    return (s['lo'] + s['hi'] - 1) // 2


def stair_estimate(s):
    """Cut index the staircase ended on (middle of the remaining interval)."""
    return (s['lo'] + s['hi']) / 2


def fit_cut(points, prefer):
    """points: list of (level index, chose_risky). Best cut index (fewest errors),
    ties broken toward `prefer` (a cut index)."""
    best, cands = None, []
    for j, c in enumerate(C.CUTS):
        err = sum(1 for li, r in points if (C.LEVELS[li] > c) != r)
        if best is None or err < best:
            best, cands = err, [j]
        elif err == best:
            cands.append(j)
    return min(cands, key=lambda j: (abs(j - prefer), j))


def plain_points(history):
    return [(t['li'], t['choseRisky']) for t in history if t['type'] == 'main' and t['mix'] == 'plain']


def edges_for(j):
    """Edge level indices for cut index j: just below (L) and just above (H) the switch point.
    If the switch point is outside 10-90% only one side exists, so the next level inward is used."""
    last = len(C.LEVELS) - 1
    if j == 0:  # gambles even at 10%
        return [(0, 'H'), (1, 'H')]
    if j == last + 1:  # stays safe even at 90%
        return [(last, 'L'), (last - 1, 'L')]
    return [(j - 1, 'L'), (j, 'H')]


def build_queue(st, history, rng):
    j = st['cut']
    toks = []
    for a in C.ALPHAS:
        for x in C.MIXES:
            for li, e in edges_for(j):
                toks.append(['edge', a, x, li, e])
    toks += [['check', i] for i in range(len(C.CHECKS))]
    slots = C.N_TRIALS - len(history)
    n_rep = max(0, slots - len(toks) - C.ZOOM_BUDGET)
    toks += [['repeat']] * n_rep
    rng.shuffle(toks)
    st['queue'] = toks


def resolve(tok, st, history, rng):
    kind = tok[0]
    if kind in ('edge', 'zoom'):
        _, a, x, li = tok[:4]
        return make_main(rng, kind, a, x, li, tok[4] if kind == 'edge' else '')
    if kind == 'check':
        return make_check(rng, tok[1])
    # repeat an earlier main question (prefer edge / confirm questions: closest to indifference)
    done = set(st['repeated'])
    cands = [i for i, t in enumerate(history) if t['type'] == 'main' and not t.get('isRepeat') and i not in done]
    pref = [i for i in cands if history[i]['stage'] in ('edge', 'confirm')]
    pool = pref or cands or [i for i, t in enumerate(history) if t['type'] == 'main']
    i = rng.choice(pool)
    st['repeated'].append(i)
    src = history[i]
    flip = rng.random() < 0.5
    t = {k: src[k] for k in ('type', 'alpha', 'mix', 'k', 'li', 'edge', 'riskySide', 'left', 'right')}
    if flip:
        t['left'], t['right'] = src['right'], src['left']
        t['riskySide'] = 'right' if src['riskySide'] == 'left' else 'left'
    t.update(stage='repeat', isRepeat=True, repeatOf=i)
    return t


def next_trial(st, history, rng):
    """Return the next trial dict, or None when the player is finished."""
    if len(history) >= C.N_TRIALS:
        return None
    if st['phase'] == 'stair':
        A, B = st['stairs']['A'], st['stairs']['B']
        if stair_done(A) and stair_done(B):
            prefer = (stair_estimate(A) + stair_estimate(B)) / 2
            st['cut'] = fit_cut(plain_points(history), prefer)
            st['confirm'] = [li for li, _ in edges_for(st['cut'])]
            rng.shuffle(st['confirm'])
            st['phase'] = 'confirm'
        else:
            name = st['turn']
            if stair_done(st['stairs'][name]):
                name = 'B' if name == 'A' else 'A'
            st['turn'] = 'B' if name == 'A' else 'A'
            t = make_main(rng, 'stair', 100, 'plain', stair_level(st['stairs'][name]))
            t['stair'] = name
            return t
    if st['phase'] == 'confirm':
        if st['confirm']:
            li = st['confirm'].pop(0)
            return make_main(rng, 'confirm', 100, 'plain', li, 'L' if C.LEVELS[li] < C.CUTS[st['cut']] else 'H')
        st['cut'] = fit_cut(plain_points(history), st['cut'])
        st['phase'] = 'main'
        build_queue(st, history, rng)
    # main phase
    if not st['queue']:
        st['queue'].append(['repeat'])
    return resolve(st['queue'].pop(0), st, history, rng)


def record_answer(st, history, trial, side, rt, rng):
    t = dict(trial)
    t['chosenSide'] = side
    t['rt'] = rt
    t['trialNumber'] = len(history) + 1
    if t['type'] == 'main':
        t['choseRisky'] = side == t['riskySide']
    else:
        t['correct'] = side == t['correctSide']
    history.append(t)

    if t['type'] != 'main':
        return
    if t['stage'] == 'stair':
        s = st['stairs'][t['stair']]
        s['n'] += 1
        if t['choseRisky']:
            s['hi'] = min(s['hi'], t['li'])
        else:
            s['lo'] = max(s['lo'], t['li'] + 1)
        if s['lo'] > s['hi']:  # contradictory answers: stop this staircase
            s['lo'] = s['hi'] = min(s['lo'], len(C.CUTS) - 1)
    elif t['stage'] in ('edge', 'zoom') and st['cut'] is not None:
        c = C.CUTS[st['cut']]
        predicted_risky = t['k'] > c
        if t['choseRisky'] != predicted_risky:
            step = -1 if t['choseRisky'] else 1  # chose risky below the switch -> switch moved down
            nxt = t['li'] + step
            key = '%s|%s' % (t['alpha'], t['mix'])
            asked = {(h['alpha'], h['mix'], h['li']) for h in history if h['type'] == 'main'}
            asked |= {(q[1], q[2], q[3]) for q in st['queue'] if q[0] in ('edge', 'zoom')}
            capacity = C.N_TRIALS - len(history) - len(st['queue'])
            if (0 <= nxt < len(C.LEVELS) and st['zoom_used'] < C.ZOOM_BUDGET
                    and st['zooms'].get(key, 0) < C.ZOOM_PER_VERSION
                    and (t['alpha'], t['mix'], nxt) not in asked):
                if capacity <= 0:  # use a planned repeat slot instead
                    for qi in range(len(st['queue']) - 1, -1, -1):
                        if st['queue'][qi][0] == 'repeat':
                            st['queue'].pop(qi)
                            capacity = 1
                            break
                if capacity > 0:
                    st['zooms'][key] = st['zooms'].get(key, 0) + 1
                    st['zoom_used'] += 1
                    pos = rng.randint(min(2, len(st['queue'])), len(st['queue']))
                    st['queue'].insert(pos, ['zoom', t['alpha'], t['mix'], nxt])


def stair_cuts(st):
    return {n: C.CUTS[int(round(stair_estimate(s)))] for n, s in st['stairs'].items()}


# =====================================================================
# oTree glue
# =====================================================================
def prizes_for(player: Player):
    top_key = player.field_maybe_none('ranking_choice') or 'tv'
    mid_key = 'airpods' if top_key == 'tv' else 'tv'
    return C.PRIZES[top_key], C.PRIZES[mid_key]


def start_engine(player: Player):
    if player.state_json:
        return
    rng = random.Random()
    st = new_state(rng)
    first = next_trial(st, [], rng)
    player.state_json = json.dumps(st)
    player.pending_json = json.dumps(first)


def payload_from(pid, top_name, mid_name, st, history):
    return dict(
        participantId=pid, topPrize=top_name, middlePrize=mid_name,
        switchCut=C.CUTS[st['cut']] if st.get('cut') is not None else None,
        stairCuts=stair_cuts(st), trials=history,
    )


def payload(player: Player):
    top, mid = prizes_for(player)
    st = json.loads(player.state_json or '{}') or new_state(random.Random())
    return payload_from(player.participant.code, top['name'], mid['name'], st, json.loads(player.history_json or '[]'))


# ---------------- pages ----------------
class Welcome(Page):
    pass


class Ranking(Page):
    form_model = 'player'
    form_fields = ['ranking_choice']

    @staticmethod
    def vars_for_template(player: Player):
        keys = ['tv', 'airpods']
        random.shuffle(keys)
        return dict(cards=[dict(key=k, **C.PRIZES[k]) for k in keys])


class Ready(Page):
    @staticmethod
    def vars_for_template(player: Player):
        top, mid = prizes_for(player)
        return dict(top=top, mid=mid)

    @staticmethod
    def before_next_page(player: Player, timeout_happened):
        start_engine(player)


class Game(Page):
    @staticmethod
    def js_vars(player: Player):
        top, mid = prizes_for(player)
        return dict(
            trial=json.loads(player.pending_json) if player.pending_json else None,
            done=player.n_done, total=C.N_TRIALS, top=top, mid=mid,
        )

    @staticmethod
    def live_method(player: Player, data):
        if not player.state_json:
            start_engine(player)
        st = json.loads(player.state_json)
        history = json.loads(player.history_json or '[]')
        pending = json.loads(player.pending_json) if player.pending_json else None
        side = data.get('side')
        if pending is not None and data.get('i') == len(history) and side in ('left', 'right'):
            rng = random.Random()
            record_answer(st, history, pending, side, int(data.get('rt') or 0), rng)
            pending = next_trial(st, history, rng)
            player.state_json = json.dumps(st)
            player.history_json = json.dumps(history)
            player.pending_json = json.dumps(pending) if pending else ''
            player.n_done = len(history)
            if st.get('cut') is not None:
                player.switch_point = C.CUTS[st['cut']]
        return {player.id_in_group: dict(n=len(history), trial=pending)}

    @staticmethod
    def error_message(player: Player, values):
        if player.n_done < C.N_TRIALS:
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
        'participant_code', 'session_code', 'top_prize', 'middle_prize', 'switch_point_pct',
        'trial_number', 'type', 'stage', 'alpha_pct', 'mixed_in', 'top_chance_plain_pct', 'edge',
        'is_repeat', 'repeat_of_trial', 'check_id', 'risky_side', 'chosen_side', 'chose_risky',
        'correct_check', 'rt_ms',
        'left_top_pct', 'left_mid_pct', 'left_none_pct', 'right_top_pct', 'right_mid_pct', 'right_none_pct',
    ]
    for p in players:
        top, mid = prizes_for(p)
        for t in json.loads(p.history_json or '[]'):
            yield [
                p.participant.code, p.session.code, top['name'], mid['name'], p.field_maybe_none('switch_point'),
                t['trialNumber'], t['type'], t['stage'], t.get('alpha', ''), t.get('mix', ''), t.get('k', ''),
                t.get('edge', ''), bool(t.get('isRepeat')),
                (t['repeatOf'] + 1) if t.get('isRepeat') else '', t.get('checkId', ''), t.get('riskySide', ''),
                t['chosenSide'], t.get('choseRisky', ''), t.get('correct', ''), t['rt'],
                t['left']['top'], t['left']['mid'], t['left']['none'],
                t['right']['top'], t['right']['mid'], t['right']['none'],
            ]


# =====================================================================
# Demo data (simulated players, for rehearsing the results page)
# =====================================================================
def simulate(n=26, seed=11):
    rng = random.Random(seed)
    out = []
    for i in range(n):
        v = 0.12 + 0.45 * rng.random()  # utility of AirPods (TV = 1, nothing = 0)
        kind = rng.random()
        # three kinds of simulated player: linear utility / certainty bonus / probability weighting
        gamma = 0.45 + 0.35 * rng.random() if kind >= 0.7 else 1.0  # 1 = linear utility
        bonus = 0.05 + 0.08 * rng.random() if 0.35 <= kind < 0.7 else 0.0  # extra value for a sure prize
        noise = 0.015 + 0.03 * rng.random()

        def w(p):
            if p <= 0:
                return 0.0
            if p >= 1:
                return 1.0
            return p ** gamma / (p ** gamma + (1 - p) ** gamma) ** (1 / gamma)

        def value(wh):  # rank-dependent: TV > AirPods > nothing
            pt, pm = wh['top'] / 100, wh['mid'] / 100
            sure = wh['top'] == 100 or wh['mid'] == 100
            return w(pt) + (w(pt + pm) - w(pt)) * v + (bonus if sure else 0.0)

        st, history = new_state(rng), []
        trial = next_trial(st, history, rng)
        while trial is not None:
            d = value(trial['left']) - value(trial['right'])
            p_left = 1 / (1 + math.exp(-d / noise))
            side = 'left' if rng.random() < p_left else 'right'
            rt = int(900 + 2400 * math.exp(-abs(d) / 0.06) + 500 * rng.random())
            record_answer(st, history, trial, side, rt, rng)
            trial = next_trial(st, history, rng)
        out.append(payload_from('demo-%d' % i, C.PRIZES['tv']['name'], C.PRIZES['airpods']['name'], st, history))
    return out


# ---------------- results (session "Report" tab in the admin) ----------------
def vars_for_admin_report(subsession: Subsession):
    players = subsession.get_players()
    finished = [p for p in players if p.n_done >= C.N_TRIALS]
    return dict(
        data_json=json.dumps([payload(p) for p in finished]),
        demo_json=json.dumps(simulate()),
        n_finished=len(finished),
        n_started=len([p for p in players if p.n_done > 0]),
        n_slots=len(players),
    )
