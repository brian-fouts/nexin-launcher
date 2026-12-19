# §12b art feedback (docs/tech/player-feedback.md AF4). Written to match `makemigrations` output; the test suite runs
# `makemigrations --check` so model and migration can't drift.

import django.db.models.functions.text
import django.db.models.lookups
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0015_feedback'),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name='feedback',
            name='api_feedback_kind_valid',
        ),
        migrations.AddField(
            model_name='feedback',
            name='art_item',
            field=models.CharField(blank=True, default='', max_length=64),
        ),
        migrations.AddField(
            model_name='feedback',
            name='art_page',
            field=models.CharField(blank=True, default='', max_length=10),
        ),
        migrations.AddField(
            model_name='feedback',
            name='art_view',
            field=models.CharField(blank=True, default='', max_length=160),
        ),
        migrations.AlterField(
            model_name='feedback',
            name='kind',
            field=models.CharField(choices=[('platform', 'platform'), ('game', 'game'), ('pitch', 'pitch'), ('art', 'art')], max_length=8),
        ),
        migrations.AddConstraint(
            model_name='feedback',
            constraint=models.CheckConstraint(condition=models.Q(('kind__in', ('platform', 'game', 'pitch', 'art'))), name='api_feedback_kind_valid'),
        ),
        migrations.AddConstraint(
            model_name='feedback',
            constraint=models.CheckConstraint(condition=models.Q(('art_page__in', ('menagerie', 'crowd', 'terrain', 'stronghold', 'effects', ''))), name='api_feedback_art_page_valid'),
        ),
        migrations.AddConstraint(
            model_name='feedback',
            constraint=models.CheckConstraint(condition=django.db.models.lookups.LessThanOrEqual(django.db.models.functions.text.Length('art_item'), 64), name='api_feedback_art_item_len'),
        ),
        migrations.AddConstraint(
            model_name='feedback',
            constraint=models.CheckConstraint(condition=django.db.models.lookups.LessThanOrEqual(django.db.models.functions.text.Length('art_view'), 160), name='api_feedback_art_view_len'),
        ),
        migrations.AddConstraint(
            model_name='feedback',
            constraint=models.CheckConstraint(condition=models.Q(models.Q(('kind', 'art'), models.Q(('art_page', ''), _negated=True)), models.Q(models.Q(('kind', 'art'), _negated=True), ('art_page', '')), _connector='OR'), name='api_feedback_art_page_iff_art'),
        ),
    ]
