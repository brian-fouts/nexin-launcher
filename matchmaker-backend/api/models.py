import secrets
import uuid
from django.conf import settings
from django.db import models
from django.db.models.functions import Length
from django.db.models.lookups import LessThanOrEqual
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager


class UserManager(BaseUserManager):
    """Custom manager for User with email and username."""

    def create_user(self, email, username, password=None, **extra_fields):
        if not email:
            raise ValueError("Users must have an email address")
        if not username:
            raise ValueError("Users must have a username")
        email = self.normalize_email(email)
        user = self.model(email=email, username=username, **extra_fields)
        user.set_password(password)  # salted, hashed via Django's default (PBKDF2)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, username, password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        return self.create_user(email, username, password, **extra_fields)

    def get_or_create_from_discord(self, discord_id, username, email=None, discord_username=None):
        """
        Get existing user by discord_id or create one (Discord OAuth2).
        email is optional; if missing we use a placeholder. username is our site username.
        discord_username is the Discord display name (stored for display/linking).
        """
        user = self.filter(discord_id=discord_id).first()
        if user:
            if discord_username is not None and user.discord_username != discord_username:
                user.discord_username = (discord_username or "")[:150]
                user.save(update_fields=["discord_username", "updated_at"])
            return user, False
        # Ensure unique username (Discord usernames are not globally unique)
        base_username = (username or "discord_user")[: 150 - 10]
        base_username = "".join(c for c in base_username if c.isalnum() or c in "._- ") or "user"
        unique_username = base_username
        n = 0
        while self.filter(username=unique_username).exists():
            n += 1
            suffix = str(n)
            unique_username = (base_username[: 150 - len(suffix) - 1] + "_" + suffix).strip()
        email = email or f"discord-{discord_id}@users.discord.placeholder"
        if self.filter(email=email).exists():
            email = f"discord-{discord_id}-{uuid.uuid4().hex[:8]}@users.discord.placeholder"
        user = self.model(
            email=self.normalize_email(email),
            username=unique_username,
            discord_id=discord_id,
            discord_username=(discord_username or "")[:150] if discord_username else None,
        )
        user.set_unusable_password()
        user.save(using=self._db)
        return user, True


class User(AbstractBaseUser):
    """
    Custom user with UUID primary key, unique email/username, and
    created_at / updated_at / last_login_at timestamps.
    Passwords are stored hashed and salted (Django default: PBKDF2).
    Can be linked to Discord via discord_id (OAuth2).
    """

    user_id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
        db_column="user_id",
    )
    email = models.EmailField(unique=True)
    username = models.CharField(max_length=150, unique=True)
    discord_id = models.CharField(max_length=32, unique=True, null=True, blank=True, db_index=True)
    discord_username = models.CharField(max_length=150, null=True, blank=True)
    # password from AbstractBaseUser (salted/hashed via set_password)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    last_login_at = models.DateTimeField(null=True, blank=True)

    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    is_superuser = models.BooleanField(default=False)

    objects = UserManager()

    USERNAME_FIELD = "username"
    REQUIRED_FIELDS = ["email"]

    class Meta:
        db_table = "api_user"

    def __str__(self):
        return self.username


def generate_app_secret():
    """Return a new random app secret (plaintext). Hash before storing."""
    return secrets.token_urlsafe(32)


# Supported hosting modes for an app (used in App.supported_modes).
APP_SUPPORTED_MODES = ("official_host", "community_host", "self_hosted")


class App(models.Model):
    """User-created app. Only the creator can update/delete or regenerate app_secret."""

    app_id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
        db_column="app_id",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    app_secret = models.CharField(max_length=128)  # hashed; plaintext only in create/regenerate response
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    # Hosting modes: official_host (only app owner creates servers), community_host (users can request servers), self_hosted (users host themselves).
    supported_modes = models.JSONField(
        default=list,
        blank=True,
        help_text="List of supported hosting modes: official_host, community_host, self_hosted",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="created_apps",
    )

    class Meta:
        db_table = "api_app"
        ordering = ["-created_at"]

    def __str__(self):
        return self.name

    def set_app_secret(self, plaintext_secret):
        from django.contrib.auth.hashers import make_password
        self.app_secret = make_password(plaintext_secret)
        self.save()


class Title(models.Model):
    """A game that starts on demand, as it announced itself at its last deploy (api/v2/titles.py)."""

    app = models.OneToOneField(App, on_delete=models.CASCADE, primary_key=True, related_name="title")
    name = models.CharField(max_length=200)  # <namespace>/<name> of its servers' template, and /<game> if that holds several
    declared = models.JSONField()
    announced_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "api_title"


class Server(models.Model):
    """An instance of an app that a user hosts. Created by a user; IP captured at creation."""

    server_id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
        db_column="server_id",
    )
    app = models.ForeignKey(App, on_delete=models.CASCADE, related_name="servers")
    server_name = models.CharField(max_length=255)
    server_description = models.TextField(blank=True)
    game_modes = models.JSONField(default=dict, blank=True)  # free-form key-value pairs
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="created_servers",
        null=True,
        blank=True,
    )
    ip_address = models.GenericIPAddressField(null=True, blank=True, unpack_ipv4=True)
    port = models.PositiveIntegerField(null=True, blank=True)
    game_frontend_url = models.URLField(max_length=512, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "api_server"
        ordering = ["-created_at"]

    def __str__(self):
        return self.server_name


class LFGGroup(models.Model):
    """Looking-for-group session created via Discord. Created by Discord user id."""

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
        db_column="id",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.CharField(max_length=32, db_index=True)  # Discord user id (snowflake)
    start_time = models.DateTimeField()
    duration = models.FloatField()
    max_party_size = models.PositiveIntegerField(null=True, blank=True)
    description = models.CharField(max_length=2048, blank=True)

    class Meta:
        db_table = "api_lfg_group"
        ordering = ["-created_at"]

    def __str__(self):
        return f"LFG {self.id} by {self.created_by}"


class LFGMember(models.Model):
    """User (by Discord id) joined to an LFG group. One membership per (lfg, discord_id)."""

    lfg = models.ForeignKey(
        LFGGroup,
        on_delete=models.CASCADE,
        related_name="members",
        db_column="lfg_id",
    )
    discord_id = models.CharField(max_length=32, db_index=True)
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "api_lfg_member"
        ordering = ["joined_at"]
        constraints = [
            models.UniqueConstraint(fields=["lfg", "discord_id"], name="api_lfg_member_unique_lfg_discord"),
        ]

    def __str__(self):
        return f"{self.discord_id} in LFG {self.lfg_id}"


class OneTimeToken(models.Model):
    """Stored jti for one-time JWTs. One valid per (user, app); deleted when token is used."""

    jti = models.CharField(max_length=64, unique=True, db_index=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="one_time_tokens",
    )
    app = models.ForeignKey(App, on_delete=models.CASCADE, related_name="one_time_tokens")
    expires_at = models.DateTimeField()

    class Meta:
        db_table = "api_one_time_token"
        constraints = [
            models.UniqueConstraint(fields=["user", "app"], name="api_one_time_token_one_per_user_app"),
        ]


FEEDBACK_KINDS = ("platform", "game", "pitch", "art")
FEEDBACK_ART_PAGES = ("menagerie", "crowd", "terrain", "stronghold", "effects", "sounds")  # §12b/§16: the art pages
FEEDBACK_ART_ITEM_MAX = 64
FEEDBACK_ART_VIEW_MAX = 160
FEEDBACK_STATUSES = ("pending", "accepted", "declined", "shipped", "hidden")
FEEDBACK_BODY_MAX = 2000
FEEDBACK_TITLE_MAX = 80
FEEDBACK_HEADLINE_MAX = 80
FEEDBACK_NAME_MAX = 24
FEEDBACK_GAME_NAME_MAX = 64


class Feedback(models.Model):
    """Player feedback from the launcher (docs/matchmaker-spec.md §12, docs/tech/player-feedback.md F6).

    Who sent it comes only from the signed identity cookie (F1). Reviewed from the Mac with `manage.py feedback`;
    accepted/shipped items are served by GET /api/v2/updates with the sender's name as credit.
    """

    KINDS = FEEDBACK_KINDS
    STATUSES = FEEDBACK_STATUSES

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    kind = models.CharField(max_length=8, choices=[(k, k) for k in FEEDBACK_KINDS])
    game_name = models.CharField(max_length=FEEDBACK_GAME_NAME_MAX, blank=True, default="")  # game kind only
    title = models.CharField(max_length=FEEDBACK_TITLE_MAX, blank=True, default="")  # pitch only
    body = models.TextField()
    identity_id = models.CharField(max_length=64)
    name = models.CharField(max_length=FEEDBACK_NAME_MAX)  # the credit: identity name at submit time
    identity_kind = models.CharField(max_length=16)
    created_at = models.DateTimeField(auto_now_add=True)
    status = models.CharField(max_length=10, choices=[(s, s) for s in FEEDBACK_STATUSES], default="pending")
    headline = models.CharField(max_length=FEEDBACK_HEADLINE_MAX, blank=True, default="")
    target = models.CharField(max_length=FEEDBACK_GAME_NAME_MAX, blank=True, default="")  # "Nexin" or a game name
    decided_at = models.DateTimeField(null=True, blank=True)
    shipped_on = models.DateField(null=True, blank=True)
    note = models.TextField(blank=True, default="")  # private, never shown to players
    # Art kind only (§12b, docs/tech/player-feedback.md AF3/AF4): which page and item, and what was showing on it.
    art_page = models.CharField(max_length=10, blank=True, default="")
    art_item = models.CharField(max_length=FEEDBACK_ART_ITEM_MAX, blank=True, default="")
    art_view = models.CharField(max_length=FEEDBACK_ART_VIEW_MAX, blank=True, default="")

    class Meta:
        db_table = "api_feedback"
        indexes = [
            models.Index(fields=["status", "created_at"], name="api_feedback_status_created"),
            models.Index(fields=["identity_id", "status"], name="api_feedback_identity_status"),
        ]
        constraints = [
            models.CheckConstraint(condition=models.Q(kind__in=FEEDBACK_KINDS), name="api_feedback_kind_valid"),
            models.CheckConstraint(condition=models.Q(status__in=FEEDBACK_STATUSES), name="api_feedback_status_valid"),
            models.CheckConstraint(condition=LessThanOrEqual(Length("body"), FEEDBACK_BODY_MAX),
                                   name="api_feedback_body_len"),
            models.CheckConstraint(condition=LessThanOrEqual(Length("title"), FEEDBACK_TITLE_MAX),
                                   name="api_feedback_title_len"),
            models.CheckConstraint(condition=LessThanOrEqual(Length("headline"), FEEDBACK_HEADLINE_MAX),
                                   name="api_feedback_headline_len"),
            models.CheckConstraint(condition=LessThanOrEqual(Length("name"), FEEDBACK_NAME_MAX),
                                   name="api_feedback_name_len"),
            models.CheckConstraint(condition=models.Q(art_page__in=(*FEEDBACK_ART_PAGES, "")),
                                   name="api_feedback_art_page_valid"),
            models.CheckConstraint(condition=LessThanOrEqual(Length("art_item"), FEEDBACK_ART_ITEM_MAX),
                                   name="api_feedback_art_item_len"),
            models.CheckConstraint(condition=LessThanOrEqual(Length("art_view"), FEEDBACK_ART_VIEW_MAX),
                                   name="api_feedback_art_view_len"),
            # (kind = 'art') = (art_page <> ''): art rows name a page, other kinds never do.
            models.CheckConstraint(condition=(models.Q(kind="art") & ~models.Q(art_page=""))
                                   | (~models.Q(kind="art") & models.Q(art_page="")),
                                   name="api_feedback_art_page_iff_art"),
        ]

    def __str__(self):
        return f"{self.kind} feedback from {self.name}"


class ArtApproval(models.Model):
    """Someone pressed Approve on a flagged art item or sound: just a note, "<name> approved this", like a feedback
    entry (owner 2026-12-20: "feedback or approval on the site is just a way of associating thoughts with a thing").
    Anyone with a name can press it, so it is untrusted and clears nothing by itself. In the owner's session on the
    Mac, `feedback approvals` lists them; the owner picks which to accept, an agent removes the flag on main and runs
    `feedback approval-done`; the rest get `feedback approval-decline`. At most one open per item per identity."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    art_page = models.CharField(max_length=10)
    art_item = models.CharField(max_length=FEEDBACK_ART_ITEM_MAX)
    identity_id = models.CharField(max_length=64)
    name = models.CharField(max_length=FEEDBACK_NAME_MAX)
    created_at = models.DateTimeField(auto_now_add=True)
    applied_at = models.DateTimeField(null=True, blank=True)
    declined_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "api_art_approval"
        constraints = [
            models.CheckConstraint(condition=models.Q(art_page__in=FEEDBACK_ART_PAGES), name="api_art_approval_page_valid"),
            models.UniqueConstraint(fields=["art_page", "art_item", "identity_id"],
                                    condition=models.Q(applied_at__isnull=True, declined_at__isnull=True),
                                    name="api_art_approval_one_open_per_identity"),
        ]

    def __str__(self):
        return f"approve {self.art_page}/{self.art_item}"


class PlayHour(models.Model):
    """One session's play in one clock hour (api/playstats.py), for the stats dashboard. Holds no player data."""

    session_id = models.CharField(max_length=64)
    game_name = models.CharField(max_length=255)  # the launcher name when it was played
    hour = models.DateTimeField(db_index=True)  # start of the clock hour, UTC
    person_seconds = models.FloatField(default=0)  # seconds x people connected

    class Meta:
        db_table = "api_play_hour"
        constraints = [models.UniqueConstraint(fields=["session_id", "hour"], name="api_play_hour_one_per_session")]

    def __str__(self):
        return f"{self.game_name} {self.hour:%Y-%m-%d %H}h"


class ActivePlayer(models.Model):
    """When each person last played anything (api/playstats.py), to count daily and monthly players. The player is a
    keyed hash of their identity id: it can be counted, not turned back into a person."""

    player = models.CharField(max_length=64, primary_key=True)
    last_played = models.DateTimeField(db_index=True)

    class Meta:
        db_table = "api_active_player"
