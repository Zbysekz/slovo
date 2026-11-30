from __future__ import annotations

from slovo_gen.vocab import Lemma, build_forms_map, inflected_forms, is_lemma_entry


def test_inflected_forms_keep_cases_and_drop_related_words() -> None:
    entry = {
        "word": "pes",
        "forms": [
            {"form": "psice", "tags": ["feminine"]},
            {"form": "psí", "tags": ["adjective", "relational"]},
            {"form": "cs-ndecl", "tags": ["inflection-template"]},
            {"form": "psa", "tags": ["genitive", "singular"]},
            {"form": "psovi", "tags": ["dative", "singular"]},
        ],
    }
    assert inflected_forms(entry) == {"psa", "psovi"}


def test_form_of_entry_is_not_a_lemma() -> None:
    assert not is_lemma_entry({"senses": [{"form_of": [{"word": "pes"}], "tags": ["form-of"]}]})
    assert is_lemma_entry({"senses": [{"glosses": ["dog"]}]})


def test_shared_form_goes_to_the_more_frequent_lemma() -> None:
    zena = Lemma("žena", {"noun"}, {"ženu", "ženy"})
    hnat = Lemma("hnát", {"verb"}, {"ženu", "žene"})
    scores = {"žena": (1e-4, 1e-4), "hnát": (1e-6, 1e-6)}
    forms = build_forms_map([zena, hnat], scores)
    assert forms["ženu"] == "žena"
    assert forms["žene"] == "hnát"


def test_form_that_is_a_lemma_is_not_mapped() -> None:
    den = Lemma("den", {"noun"}, {"dne", "dni"})
    dno = Lemma("dno", {"noun"}, {"dna"})
    dni = Lemma("dni", {"noun"}, set())
    forms = build_forms_map([den, dno, dni], {"den": (1.0, 1.0), "dno": (0.1, 0.1), "dni": (0.01, 0.01)})
    assert "dni" not in forms
    assert forms["dne"] == "den"
