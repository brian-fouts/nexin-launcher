from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("tower", "0002_play_progress")]
    operations = [
        migrations.CreateModel(
            name="Tuning",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("signature", models.CharField(max_length=16, unique=True)),
                ("meta", models.JSONField(default=dict)),
                ("config", models.JSONField()),
                ("game_map", models.JSONField()),
                ("first_played", models.DateTimeField(auto_now_add=True)),
            ],
        ),
    ]
