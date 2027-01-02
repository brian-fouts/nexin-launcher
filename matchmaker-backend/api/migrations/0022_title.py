import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0021_active_player'),
    ]

    operations = [
        migrations.CreateModel(
            name='Title',
            fields=[
                ('app', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, primary_key=True, related_name='title', serialize=False, to='api.app')),
                ('name', models.CharField(max_length=200)),
                ('declared', models.JSONField()),
                ('announced_at', models.DateTimeField(auto_now=True)),
            ],
            options={
                'db_table': 'api_title',
            },
        ),
    ]
