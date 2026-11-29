from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True
    dependencies = []
    operations = [
        migrations.CreateModel(
            name="Play",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("session_id", models.CharField(db_index=True, max_length=64)),
                ("player_key", models.CharField(db_index=True, max_length=16)),
                ("config_hash", models.CharField(db_index=True, max_length=16)),
                ("level_reached", models.IntegerField()),
                ("conceded", models.BooleanField(default=False)),
                ("lives_left", models.IntegerField()),
                ("seconds", models.FloatField()),
                ("result", models.CharField(blank=True, max_length=200)),
                ("log", models.JSONField()),
                ("created", models.DateTimeField(auto_now_add=True, db_index=True)),
            ],
            options={"ordering": ["-created"]},
        ),
    ]
