from os import environ

SESSION_CONFIGS = [
    dict(
        name='spin_or_stay',
        display_name='Spin or Stay (linear utility / Herstein-Milnor Axiom 3)',
        app_sequence=['spin_or_stay'],
        num_demo_participants=1,
    ),
]

SESSION_CONFIG_DEFAULTS = dict(
    real_world_currency_per_point=1.00, participation_fee=0.00, doc=""
)

PARTICIPANT_FIELDS = []
SESSION_FIELDS = []

# A room gives the class one fixed link (good for a QR code on a slide).
# Players who open it before you start the session see a waiting screen.
ROOMS = [
    dict(name='econ_class', display_name='Advanced Economic Theory class'),
]

LANGUAGE_CODE = 'en'
REAL_WORLD_CURRENCY_CODE = 'USD'
USE_POINTS = True

ADMIN_USERNAME = 'admin'
# Set OTREE_ADMIN_PASSWORD as a config var on Heroku.
ADMIN_PASSWORD = environ.get('OTREE_ADMIN_PASSWORD')

DEMO_PAGE_INTRO_HTML = """
<b>Spin or Stay</b>: a classroom experiment testing linear utility
(Herstein &amp; Milnor 1953, Axiom 3).
"""

SECRET_KEY = environ.get('OTREE_SECRET_KEY', '7361902237481')

