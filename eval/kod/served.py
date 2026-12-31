"""What every runner shares: a label is read the way the service reads it, and a report says which dictionary it used."""
from nutriscan import pipeline

DICTIONARY_LABELS = {True: "taslak satırlar dahil (kuru koşu)", False: "yalnız iki kişinin onayladığı satırlar (ürün)"}


def read(dictionary, text):
    """[(Mention, Match)] of the ingredients, then of the "may contain" mentions, from the service's own function."""
    analysis = pipeline.analyze(text, {}, False, [], dictionary=dictionary, rules=[])
    return analysis.matched + analysis.may_matched
