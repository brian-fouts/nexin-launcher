# Approve button for flagged art and sounds (owner 2026-12-20): who may approve (StaffIdentity) and the approvals
# waiting for the owner's feedback flow to clear the flag on main (ArtApproval). New tables only; reversible (drops
# them). Literal page tuple on purpose (migrations are frozen); a test pins it == FEEDBACK_ART_PAGES.
import uuid

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0017_feedback_art_sounds'),
    ]

    operations = [
        migrations.CreateModel(
            name='StaffIdentity',
            fields=[
                ('identity_id', models.CharField(max_length=64, primary_key=True, serialize=False)),
                ('note', models.CharField(blank=True, default='', max_length=80)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
            ],
            options={'db_table': 'api_staff_identity'},
        ),
        migrations.CreateModel(
            name='ArtApproval',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('art_page', models.CharField(max_length=10)),
                ('art_item', models.CharField(max_length=64)),
                ('identity_id', models.CharField(max_length=64)),
                ('name', models.CharField(max_length=24)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('applied_at', models.DateTimeField(blank=True, null=True)),
            ],
            options={
                'db_table': 'api_art_approval',
                'constraints': [
                    models.CheckConstraint(condition=models.Q(('art_page__in', ('menagerie', 'crowd', 'terrain', 'stronghold', 'effects', 'sounds'))), name='api_art_approval_page_valid'),
                    models.UniqueConstraint(condition=models.Q(('applied_at__isnull', True)), fields=('art_page', 'art_item'), name='api_art_approval_one_waiting'),
                ],
            },
        ),
    ]
