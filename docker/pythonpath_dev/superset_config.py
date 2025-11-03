import os

# Flask App Builder configuration
SECRET_KEY = os.getenv("SUPERSET_SECRET_KEY", "superset_key_1234")

# SQLAlchemy configuration
SQLALCHEMY_DATABASE_URI = os.getenv("SUPERSET_SQLALCHEMY_DATABASE_URI", "postgresql+psycopg2://myuser:mypassword@host.docker.internal:5435/new_superset_b")
SQLALCHEMY_TRACK_MODIFICATIONS = False

# Redis configuration
REDIS_HOST = os.getenv("REDIS_HOST", "redis")
REDIS_PORT = os.getenv("REDIS_PORT", 6379)

# Celery configuration
class CeleryConfig:
    BROKER_URL = os.getenv("CELERY_BROKER_URL", f"redis://{REDIS_HOST}:{REDIS_PORT}/0")
    CELERY_IMPORTS = ("superset.sql_lab", "superset.tasks")
    CELERY_RESULT_BACKEND = os.getenv("CELERY_RESULT_BACKEND", f"redis://{REDIS_HOST}:{REDIS_PORT}/0")
    CELERYD_LOG_LEVEL = "INFO"
    CELERYD_PREFETCH_MULTIPLIER = 10
    CELERY_ACKS_LATE = True
    BROKER_CONNECTION_RETRY = True  # For Celery compatibility
    CELERY_ANNOTATIONS = {
        "sql_lab.get_sql_results": {"rate_limit": "100/s"},
        "email_reports.send": {"rate_limit": "1/s", "time_limit": 120, "soft_time_limit": 150, "ignore_result": True},
    }
    CELERYBEAT_SCHEDULE = {
        "email_reports.schedule_hourly": {
            "task": "email_reports.schedule_hourly",
            "schedule": 3600,
        },
        "cache-warmup-hourly": {
            "task": "cache-warmup",
            "schedule": 3600,  # hourly
            "kwargs": {
                "strategy_name": "top_n_dashboards",
                "top_n": 5,
                "since": "7 days ago",
            },
        },
    }
    # Set worker to retry connections (the older pre-Celery 5 approach)
    BROKER_CONNECTION_RETRY = True
    BROKER_CONNECTION_MAX_RETRIES = 10

CELERY_CONFIG = CeleryConfig

# Feature configuration
FEATURE_FLAGS = {
    "ALERT_REPORTS": True,
    "EMBEDDED_SUPERSET": True,
    "ENABLE_TEMPLATE_PROCESSING": True,
    "ENABLE_TEMPLATE_REMOVE_FILTERS": True,
    "SQLLAB_TEMPLATE_PROCESSOR_ENABLED": True,
}

# Caching configuration
CACHE_CONFIG = {
    'CACHE_TYPE': 'redis',
    'CACHE_DEFAULT_TIMEOUT': 300,
    'CACHE_KEY_PREFIX': 'superset_',
    'CACHE_REDIS_HOST': REDIS_HOST,
    'CACHE_REDIS_PORT': REDIS_PORT,
    'CACHE_REDIS_DB': 1,
}

DATA_CACHE_CONFIG = CACHE_CONFIG

# Database connection pooling
DB_POOL_SIZE = 10
DB_POOL_TIMEOUT = 30
DB_POOL_RECYCLE = 3600
SQLLAB_TIMEOUT = 300
SQLLAB_ASYNC_TIME_LIMIT_SEC = 300

# Enable Jinja template processing
ENABLE_TEMPLATE_PROCESSING = True

# SQL Lab specific configurations
SQLLAB_TEMPLATE_PROCESSOR_ENABLED = True
ENABLE_TEMPLATE_REMOVE_FILTERS = True

from custom_user_model import CustomSecurityManager
CUSTOM_SECURITY_MANAGER = CustomSecurityManager

from custom_template_processor import CustomTemplateProcessor
JINJA_CONTEXT_ADDONS = {
    "cmis_id": lambda: CustomTemplateProcessor().cmis_id(),
    "attendance_id": lambda: CustomTemplateProcessor().attendance_id(),
    "ticket_id": lambda: CustomTemplateProcessor().ticket_id(),
    "ichat_id": lambda: CustomTemplateProcessor().ichat_id(),
    "mobilizer_id": lambda: CustomTemplateProcessor().mobilizer_id(),
    "mentoring_id": lambda: CustomTemplateProcessor().mentoring_id(),
    "quiz_id": lambda: CustomTemplateProcessor().quiz_id(),
    "cmis_user_id": lambda: CustomTemplateProcessor().cmis_user_id(),
    "cmis_member_id": lambda: CustomTemplateProcessor().cmis_member_id(),
    "attendance_username": lambda: CustomTemplateProcessor().attendance_username(),
    "mobilizer_user_id": lambda: CustomTemplateProcessor().mobilizer_user_id(),
    "mentoring_user_id": lambda: CustomTemplateProcessor().mentoring_user_id(),
    "current_user_roles": lambda: CustomTemplateProcessor().user_roles(),
    "has_role": lambda role_name: CustomTemplateProcessor().has_role(role_name),
    "current_user_cmis_role_ids": lambda: CustomTemplateProcessor().current_user_cmis_role_ids(),
}

# Custom Logo and Favicon Configuration
APP_NAME = "Anudip"
APP_ICON = "/static/assets/images/logo.png"
FAVICONS = [{"href": "/static/assets/images/logo.png"}]
