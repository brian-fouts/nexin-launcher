import json

from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

from . import nexin


@require_GET
def health(_request):
    s = nexin.spec()
    return JsonResponse({"status": "ok", "service": f"{s.slug}-backend", "game": s.slug})


@csrf_exempt
@require_POST
def control_sessions(request):
    """The matchmaker's `POST <control_url>sessions` (in-cluster only; not routed by the Ingress)."""
    server = nexin.server()
    if server is None:
        return JsonResponse({"reason": "not configured"}, status=404)
    try:
        body = json.loads(request.body or b"{}")
    except ValueError:
        return JsonResponse({"reason": "bad json"}, status=400)
    status, data = server.handle_control(dict(request.headers), body)
    return JsonResponse(data, status=status)
