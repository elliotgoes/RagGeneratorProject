from api.rag_service import score_to_label


def test_score_to_label_classifies_confidence_levels():
    assert score_to_label(0.92) == "Confiabilidade Alta"
    assert score_to_label(0.67) == "Confiabilidade Média"
    assert score_to_label(0.2) == "Confiabilidade Baixa"
