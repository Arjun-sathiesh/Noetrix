from contextvars import ContextVar
from functools import wraps

cloud_allowed = ContextVar("cloud_allowed", default=False)


def guarded_node(function):
    @wraps(function)
    def run(state):
        policy = cloud_allowed.set(state.get("allow_cloud_analysis") is True)
        try:
            return function(state)
        finally:
            cloud_allowed.reset(policy)
    return run
