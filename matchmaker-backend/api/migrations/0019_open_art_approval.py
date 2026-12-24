# Approve is open to every visitor (owner 2026-12-20: "there is no authentication for this site. anyone can hit any
# button"): an approval is an untrusted note the owner accepts or declines in session. Drops the staff table (nobody was
# ever added), adds declined_at (nullable, no default: instant on Postgres) and moves "one waiting per item" to "one
# open per item per identity" (a weaker unique index, so every existing row satisfies it). Reversible except for the
# staff rows, which never existed.
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0018_staff_art_approval'),
    ]

    operations = [
        migrations.DeleteModel(name='StaffIdentity'),
        migrations.AddField(
            model_name='artapproval',
            name='declined_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.RemoveConstraint(model_name='artapproval', name='api_art_approval_one_waiting'),
        migrations.AddConstraint(
            model_name='artapproval',
            constraint=models.UniqueConstraint(
                condition=models.Q(('applied_at__isnull', True), ('declined_at__isnull', True)),
                fields=('art_page', 'art_item', 'identity_id'), name='api_art_approval_one_open_per_identity'),
        ),
    ]
