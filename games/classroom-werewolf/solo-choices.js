/* Shared by all ten solo chapters. Selecting never submits an answer. */
globalThis.ClassroomChoiceUI = {
    create(React, jsx, withReadings) {
        return function StoryChoices({ choices, onChoose }) {
            const [selected, select] = React.useState(null);
            const [submitted, setSubmitted] = React.useState(false);
            const sent = React.useRef(false);
            const current = choices.find(choice => choice.id === selected);
            function confirm(event) {
                if (!current || sent.current || event.detail > 1) return;
                sent.current = true;
                setSubmitted(true);
                onChoose(current.id);
            }
            return withReadings(jsx.jsxs('div', {
                className: 'story-choice-picker',
                children: [
                    jsx.jsx('p', { className: 'story-choice-instruction', children: 'ことばを えらび、「これにする」で きめてね。' }),
                    jsx.jsx('div', {
                        className: 'story-choices',
                        children: choices.map(choice => jsx.jsxs('button', {
                            type: 'button', className: 'story-choice' + (selected === choice.id ? ' selected' : ''),
                            'aria-pressed': selected === choice.id, disabled: submitted,
                            // Keep focus here; Enter repeats must never reach Confirm.
                            onClick: () => { if (!sent.current) select(choice.id); },
                            children: [jsx.jsx('span', { className: 'choice-letter', children: choice.id }),
                                jsx.jsx('span', { children: choice.text })]
                        }, choice.id))
                    }),
                    jsx.jsx('p', { className: 'story-choice-status', role: 'status', 'aria-live': 'polite',
                        children: current ? `${current.id} を えらんだよ。まだ えらび直せるよ。` : 'まだ えらんでいません。' }),
                    jsx.jsx('button', { type: 'button', className: 'button primary full story-choice-confirm',
                        disabled: !current || submitted, onClick: confirm, children: 'これにする' })
                ]
            }));
        };
    }
};
