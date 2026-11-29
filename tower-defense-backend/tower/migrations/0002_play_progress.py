import django.utils.timezone
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("tower", "0001_initial")]
    operations = [
        migrations.AlterField("play", "session_id", models.CharField(max_length=64, unique=True)),
        migrations.AddField("play", "outcome", models.CharField(
            choices=[("playing", "playing"), ("lost", "lost"), ("conceded", "conceded")],
            db_index=True, default="playing", max_length=10)),
        migrations.AddField("play", "stats", models.JSONField(default=dict)),
        migrations.AddField("play", "updated", models.DateTimeField(auto_now=True, default=django.utils.timezone.now),
                            preserve_default=False),
    ]
