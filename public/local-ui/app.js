(() => {
  'use strict';

  const form = document.querySelector('#analysis-form');
  const markInput = document.querySelector('#mark');
  const descriptionInput = document.querySelector('#business-description');
  const limitInput = document.querySelector('#enrichment-limit');
  const submitButton = document.querySelector('#submit-button');
  const formError = document.querySelector('#form-error');
  const status = document.querySelector('#analysis-status');
  const resultSection = document.querySelector('#result');
  let pending = false;

  const text = (tag, value, className) => {
    const element = document.createElement(tag);
    element.textContent = String(value);
    if (className) element.className = className;
    return element;
  };

  const showError = (message) => {
    formError.textContent = message;
    formError.hidden = false;
  };

  const clearError = () => {
    formError.textContent = '';
    formError.hidden = true;
  };

  const setPending = (value) => {
    pending = value;
    for (const control of form.elements) control.disabled = value;
    submitButton.textContent = value ? 'Analisando...' : 'Analisar marca';
    status.textContent = value
      ? 'Consultando e preparando a análise preliminar.'
      : '';
  };

  const renderList = (containerId, items, emptyMessage) => {
    const container = document.querySelector(containerId);
    container.replaceChildren();
    if (!Array.isArray(items) || items.length === 0) {
      container.append(text('li', emptyMessage, 'empty-state'));
      return;
    }
    for (const item of items) container.append(text('li', item));
  };

  const renderSummary = (data) => {
    const summary = data.summary;
    const grid = document.querySelector('#summary-grid');
    grid.replaceChildren();
    const values = [
      ['Marca', summary.mark],
      ['Resultados únicos', summary.totalUniqueResults],
      ['Selecionados', summary.selectedCandidates],
      ['Enriquecidos', summary.enrichedCandidates],
      ['Analisados', summary.analyzedCandidates],
      ['Contexto limitado', summary.contextTruncated ? 'Sim' : 'Não'],
    ];
    for (const [label, value] of values) {
      const wrapper = document.createElement('div');
      wrapper.className = 'summary-item';
      wrapper.append(text('dt', label), text('dd', value));
      grid.append(wrapper);
    }

    const warnings = document.querySelector('#warnings');
    warnings.replaceChildren();
    for (const warning of data.warnings ?? []) {
      warnings.append(text('p', warning, 'notice'));
    }
  };

  const dimensionLabels = {
    nominativeAssessment: 'Aspecto nominativo',
    phoneticAssessment: 'Aspecto fonético',
    conceptualAssessment: 'Aspecto conceitual',
    goodsServicesAssessment: 'Produtos e serviços',
    proceduralObservations: 'Observações processuais',
  };

  const renderAssessmentDimensions = (container, assessment) => {
    if (!assessment) return;
    for (const [key, label] of Object.entries(dimensionLabels)) {
      const dimension = assessment[key];
      if (!dimension) continue;
      const block = document.createElement('div');
      block.className = 'dimension';
      block.append(
        text('strong', `${label} — ${dimension.level}`),
        text('p', dimension.conciseInference),
      );
      if (dimension.factualBasis?.length) {
        const list = document.createElement('ul');
        for (const fact of dimension.factualBasis) list.append(text('li', fact));
        block.append(list);
      }
      container.append(block);
    }
  };

  const renderCandidates = (data) => {
    const container = document.querySelector('#candidates');
    container.replaceChildren();
    if (!data.candidates?.length) {
      container.append(text('p', 'Nenhum candidato foi aprofundado.', 'empty-state'));
      return;
    }

    for (const candidate of data.candidates) {
      const assessment = data.preliminaryAnalysis.candidates.find(
        (item) => item.processNumber === candidate.processNumber,
      );
      const card = document.createElement('article');
      card.className = 'candidate-card';
      card.dataset.processNumber = candidate.processNumber;

      const header = document.createElement('div');
      header.className = 'candidate-header';
      const title = document.createElement('div');
      title.append(
        text('h4', `${candidate.rank}. ${candidate.mark}`),
        text('p', `Processo ${candidate.processNumber}`),
      );
      header.append(
        title,
        text('span', `Score nominativo ${candidate.similarity.score.toFixed(2)}`, 'score'),
      );

      const facts = document.createElement('dl');
      facts.className = 'candidate-facts';
      for (const [label, value] of [
        ['Status', candidate.status],
        ['Titular', candidate.holder],
        ['Apresentação', candidate.presentation],
        ['Natureza', candidate.nature],
      ]) {
        const wrapper = document.createElement('div');
        wrapper.append(text('dt', label), text('dd', value || 'Não informado'));
        facts.append(wrapper);
      }

      const classes = document.createElement('div');
      classes.className = 'candidate-section';
      classes.append(text('h5', 'Classes'));
      if (candidate.classes.length === 0) {
        classes.append(text('p', 'Nenhuma classe disponível.', 'empty-state'));
      } else {
        const list = document.createElement('ul');
        for (const item of candidate.classes) {
          const suffix = item.specificationsTruncated ? ' — dados limitados' : '';
          list.append(
            text(
              'li',
              `${item.code} (${item.system}) — ${item.specifications.join('; ') || 'sem especificações'}${suffix}`,
            ),
          );
        }
        classes.append(list);
      }

      const analysis = document.createElement('div');
      analysis.className = 'candidate-section';
      analysis.append(text('h5', 'Avaliação preliminar'));
      if (assessment) {
        analysis.append(
          text('p', `${assessment.attentionLevel}: ${assessment.rationale}`),
        );
        renderAssessmentDimensions(analysis, assessment);
        if (assessment.evidenceReferences?.length) {
          const evidence = document.createElement('ul');
          for (const reference of assessment.evidenceReferences) {
            evidence.append(
              text(
                'li',
                `Evidência ${reference.processNumber}: ${reference.fields.join(', ')}`,
              ),
            );
          }
          analysis.append(text('h5', 'Referências de evidência'), evidence);
        }
      } else {
        analysis.append(
          text('p', 'Sem assessment correspondente no output preliminar.', 'empty-state'),
        );
      }

      card.append(header, facts, classes, analysis);
      container.append(card);
    }
  };

  const renderResult = (data) => {
    document.querySelector('#output-version').textContent =
      `Schema ${data.summary.outputSchemaVersion}`;
    document.querySelector('#preliminary-summary').textContent =
      data.preliminaryAnalysis.summary;
    const overall = data.preliminaryAnalysis.overallAttention;
    const overallBox = document.querySelector('#overall-attention');
    overallBox.replaceChildren(
      text('strong', `Atenção geral: ${overall.level}`),
      text('p', overall.rationale),
    );

    renderSummary(data);
    renderCandidates(data);
    renderList(
      '#favorable-points',
      data.preliminaryAnalysis.favorablePoints,
      'Nenhum ponto favorável informado.',
    );
    renderList(
      '#attention-points',
      data.preliminaryAnalysis.attentionPoints,
      'Nenhum ponto de atenção informado.',
    );
    renderList(
      '#limitations',
      data.preliminaryAnalysis.limitations,
      'Nenhuma limitação adicional informada.',
    );
    resultSection.hidden = false;
    resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (pending) return;
    clearError();

    const mark = markInput.value.trim();
    if (!mark) {
      showError('Informe a marca que deseja analisar.');
      markInput.focus();
      return;
    }

    setPending(true);
    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mark,
          businessDescription: descriptionInput.value.trim(),
          enrichmentLimit: Number.parseInt(limitInput.value, 10),
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(
          payload?.error?.message ?? 'Não foi possível concluir a análise.',
        );
      }
      renderResult(payload);
      status.textContent = 'Análise concluída.';
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Não foi possível concluir a análise.';
      showError(message);
      status.textContent = '';
    } finally {
      setPending(false);
    }
  });
})();
