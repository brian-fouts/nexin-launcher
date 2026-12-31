import json

from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

from . import nexin


@require_GET
def health(request):
    return JsonResponse({"status": "ok", "service": "game-backend"})


@csrf_exempt
@require_POST
def control_sessions(request):
    """The matchmaker's `POST <control_url>sessions` (in-cluster only; not routed by the Ingress)."""
    try:
        body = json.loads(request.body or b"{}")
    except ValueError:
        return JsonResponse({"reason": "bad json"}, status=400)
    status, data = nexin.get().handle_control(dict(request.headers), body)
    return JsonResponse(data, status=status)


@require_GET
def load(request):
    """Has this pod room for another game? Asked by the autoscaler (in-cluster only, like control_sessions)."""
    return JsonResponse(nexin.get().load())
