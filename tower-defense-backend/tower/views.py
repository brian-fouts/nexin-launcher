from django.http import JsonResponse
from django.views.decorators.http import require_GET

from tower.map_config import get_map_definition


@require_GET
def health(_request):
    return JsonResponse({"status": "ok", "service": "tower-defense-backend"})


@require_GET
def starter_config(_request):
    map_definition = get_map_definition()
    return JsonResponse(
        {
            "map": map_definition,
            "player": {"startingGold": 300, "startingLives": 20},
            "waves": {"startingWave": 1},
            "towers": [
                {"type": "archer", "cost": 100, "damage": 8, "range": 110},
                {"type": "cannon", "cost": 175, "damage": 20, "range": 90},
            ],
        }
    )


import json

from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST


@csrf_exempt
@require_POST
def control_sessions(request):
    """The matchmaker's `POST <control_url>sessions` (in-cluster only; not routed by the Ingress)."""
    from . import nexin
    try:
        body = json.loads(request.body or b"{}")
    except ValueError:
        return JsonResponse({"reason": "bad json"}, status=400)
    status, data = nexin.get().handle_control(dict(request.headers), body)
    return JsonResponse(data, status=status)
