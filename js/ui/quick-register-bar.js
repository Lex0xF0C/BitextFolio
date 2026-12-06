import { el } from './render-helpers.js';

/**
 * Quick-register bar (register an EN/JA term pair into the glossary from the text).
 * Extracted from workspace.js (AGENTS.md section 5.3 step 3); behavior unchanged.
 * Mutates only the passed `qState` draft object (same object workspace.js keeps).
 *
 * @param {object} qState { enText, jaText, exactMatch, jaSuggestions }
 * @param {string} groupId
 * @param {{ registerTermPair: Function, showToast: Function, onClose: () => void, onRegistered: (ok: boolean) => void }} cb
 */
export function renderQuickRegisterBar(qState, groupId, { registerTermPair, showToast, onClose, onRegistered }) {
  const enQuickInput = el('input', {
    type: 'text',
    className: 'text-input',
    value: qState.enText,
    placeholder: '登録する英語の単語・語句を入力...',
    'aria-label': '登録する英語語句',
    onInput: (ev) => {
      qState.enText = ev.target.value;
    },
  });
  const jaQuickInput = el('input', {
    type: 'text',
    className: 'text-input',
    value: qState.jaText,
    dataset: { quickRegJa: groupId },
    placeholder: '対応する日本語訳を入力（| で複数可）または下の候補をクリック...',
    'aria-label': '登録する日本語訳',
    onInput: (ev) => {
      qState.jaText = ev.target.value;
    },
  });

  const exactQuickCheck = el('input', {
    type: 'checkbox',
    checked: Boolean(qState.exactMatch),
    onChange: (ev) => {
      qState.exactMatch = ev.target.checked;
    },
  });

  const submitQuick = async () => {
    const enVal = enQuickInput.value.trim();
    const jaVal = jaQuickInput.value.trim();
    if (!enVal || !jaVal) {
      showToast('英語語句と日本語訳の両方を入力してください', true);
      return;
    }
    const ok = await registerTermPair({
      enHeadword: enVal,
      jaAccepted: jaVal.split(/[|;；、,]/).map((s) => s.trim()).filter(Boolean),
      caseSensitive: /^[A-Z0-9-]+$/.test(enVal),
      exactMatch: exactQuickCheck.checked,
      notes: '本文から登録',
      mergeIfExists: true,
    });
    onRegistered(ok);
  };

  const onQuickKey = (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      submitQuick();
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      onClose();
    }
  };
  enQuickInput.addEventListener('keydown', onQuickKey);
  jaQuickInput.addEventListener('keydown', onQuickKey);

  const chipsRow =
    qState.jaSuggestions && qState.jaSuggestions.length > 0
      ? el('div', { className: 'toolbar-group' }, [
          el('span', { className: 'meta-sep', textContent: 'この枠の和文候補:' }),
          ...qState.jaSuggestions.map((cand) =>
            el('button', {
              type: 'button',
              className: 'btn btn-xs candidate-chip-btn',
              textContent: cand,
              onClick: () => {
                qState.jaText = cand;
                jaQuickInput.value = cand;
                jaQuickInput.focus();
              },
            }),
          ),
        ])
      : null;



  return (
    el('div', { className: 'quick-register-bar' }, [
      el('div', { className: 'ja-block-editor-header' }, [
        el('strong', { textContent: '翻訳メモリ・用語集に登録（単語・語句ペア）' }),
        el('button', {
          type: 'button',
          className: 'btn btn-xs',
          textContent: '閉じる',
          onClick: onClose,
        }),
      ]),
      el('div', { className: 'glossary-form-grid' }, [
        el('div', { className: 'form-field' }, [
          el('label', { className: 'form-label', textContent: '英語語句（EN）' }),
          enQuickInput,
        ]),
        el('div', { className: 'form-field' }, [
          el('label', { className: 'form-label', textContent: '日本語訳（JA）' }),
          jaQuickInput,
        ]),
      ]),
      chipsRow,
      el('div', { className: 'toolbar-group' }, [
        el(
          'label',
          {
            className: 'checkbox-label',
            title:
              'ONにすると複数形や-ed/-ing等の自動語幹展開を行わず、登録した英語表記に完全一致する箇所のみに反応します',
          },
          [
            exactQuickCheck,
            document.createTextNode('単複・活用を区別する（厳密一致）'),
          ],
        ),
        el('button', {
          type: 'button',
          className: 'btn btn-primary btn-xs',
          textContent: '翻訳メモリ・用語集に登録 (Enter)',
          onClick: submitQuick,
        }),
      ]),
    ])
  );
}
