# §16 Sounds page (docs/tech/sounds-page.md M1): art feedback accepts page "sounds". Widening only: the check
# constraint is dropped and re-added with one more allowed value; no column or data changes. Reversible: going back
# re-adds the old constraint, which fails cleanly (IntegrityError, nothing changed) only if `sounds` rows exist —
# delete or move them first. Literal tuple on purpose (migrations are frozen); a test pins it == FEEDBACK_ART_PAGES.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0016_feedback_art'),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name='feedback',
            name='api_feedback_art_page_valid',
        ),
        migrations.AddConstraint(
            model_name='feedback',
            constraint=models.CheckConstraint(condition=models.Q(('art_page__in', ('menagerie', 'crowd', 'terrain', 'stronghold', 'effects', 'sounds', ''))), name='api_feedback_art_page_valid'),
        ),
    ]
