import json

from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

from . import catalog


@require_GET
def health(_request):
    return JsonResponse({"status": "ok", "service": "arcade-backend", "games": sorted(catalog.GAMES)})


@csrf_exempt
@require_POST
def control_sessions(request, slug):
    """The matchmaker's `POST <control_url>sessions` for one game (in-cluster only; not routed by the Ingress)."""
    from . import nexin
    server = nexin.server(slug)
    if server is None:
        return JsonResponse({"reason": "unknown game"}, status=404)
    try:
        body = json.loads(request.body or b"{}")
    except ValueError:
        return JsonResponse({"reason": "bad json"}, status=400)
    status, data = server.handle_control(dict(request.headers), body)
    return JsonResponse(data, status=status)
