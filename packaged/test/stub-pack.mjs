// Stubbed paid-pack JSON for tests and local screenshots. Not used in production.

export function stubPaidPackJson({ modules = 3 } = {}) {
  const all = [
    {
      title: 'Why model scores are not enough',
      takeaways: [
        'A high benchmark score does not tell a clinic whether the tool is safe on a busy ward.',
        'Stakeholders outside the AI team need evidence from real users, not only lab metrics.',
      ],
      exercise: {
        title: 'Reality-gap audit',
        prompt: 'Pick one AI tool your organisation already uses. List three ways a dashboard score could hide a failure for clinical educators.',
        debrief: 'Listen for examples that involve real users, time pressure, or missing context.',
        sourceQuote: 'Decision-makers lack systematic evidence about AI behaviour under real-world user variability.',
      },
      slides: [
        { heading: 'The reality gap', bullets: ['Lab metrics vs lived use', 'Who is missing from the evaluation'], visualDescription: 'Two columns: benchmark score and ward outcome' },
        { heading: 'What lecturers should ask', bullets: ['Who used the tool?', 'Under what constraints?', 'What failed in practice?'], visualDescription: 'Checklist on a whiteboard' },
      ],
    },
    {
      title: 'Turn concerns into a teaching protocol',
      takeaways: [
        'Start from the questions clinicians actually ask, then choose a measure that can answer them.',
        'A workshop can rehearse that translation before anyone buys or deploys a tool.',
      ],
      exercise: {
        title: 'Stakeholder question rewrite',
        prompt: 'Rewrite one vague worry about AI evaluation as a question a trainer could test in a 20-minute activity.',
        debrief: 'Good rewrites name the user, the setting, and the decision the evidence should support.',
        sourceQuote: 'Organizations want to identify viable AI use cases in advance and convert pilot deployments into durable successes.',
      },
      slides: [
        { heading: 'From concern to measure', bullets: ['Name the stakeholder', 'Name the decision', 'Name the signal'], visualDescription: 'Three-step arrow' },
        { heading: 'Worked example', bullets: ['Concern: unsafe advice', 'Measure: disagreement with local protocol'], visualDescription: 'Sample evaluation card' },
      ],
    },
    {
      title: 'Practise a field check',
      takeaways: [
        'Field testing, red teaming, and follow-up studies produce evidence that travel across sites.',
        'Close the workshop by agreeing one check the group will run after they leave.',
      ],
      exercise: {
        title: 'Mini field plan',
        prompt: 'Draft a one-page field check for CIRCLE-style evaluation: who you would observe, what you would record, and when you would stop.',
        debrief: 'Push groups to include a stop rule, not only a success metric.',
        sourceQuote: 'Field testing, red teaming, and longitudinal studies produce systematic knowledge that is comparable across sites yet sensitive to local context.',
      },
      slides: [
        { heading: 'A small field check', bullets: ['Observe real users', 'Record failures', 'Compare across sites'], visualDescription: 'Timeline of a two-week check' },
        { heading: 'Close', bullets: ['One decision', 'One owner', 'One review date'], visualDescription: 'Action table' },
      ],
    },
    {
      title: 'Govern from downstream effects',
      takeaways: [
        'Governance should follow what happened after deployment, not only what the model card claimed.',
        'Trainers can give leaders a short evidence pack instead of a slogan about responsible AI.',
      ],
      exercise: {
        title: 'Decision memo',
        prompt: 'Write a six-line memo to a training lead: continue, pause, or redesign the tool, using only evidence the workshop produced.',
        debrief: 'Reject memos that cite a score with no user or setting.',
        sourceQuote: 'Governance can then rest on materialized downstream effects rather than theoretical capabilities.',
      },
      slides: [
        { heading: 'What leaders need', bullets: ['Effect on users', 'Limits of the evidence', 'Next check'], visualDescription: 'One-page memo template' },
        { heading: 'Keep the source honest', bullets: ['Quote the paper', 'Do not invent citations'], visualDescription: 'Citation box with arXiv id from the upload' },
      ],
    },
  ];
  return {
    title: 'CIRCLE in practice: evaluating AI where people actually work',
    summary: 'This workshop helps clinical educators judge AI tools by what happens in real settings. Participants leave able to turn a paper about evaluation into questions, exercises, and a short field check they can run with colleagues.',
    outcomes: [
      'Participants can explain why a benchmark score is not enough for a deployment decision.',
      'Participants can rewrite a stakeholder worry as a testable workshop question.',
      'Participants can design a small field check with a stop rule.',
      'Participants can brief a training lead using downstream evidence rather than slogans.',
    ],
    facilitatorNotes: 'Keep the paper visible. When a group drifts into model trivia, bring them back to users, constraints, and the decision the evidence should support.',
    modules: all.slice(0, modules),
  };
}

export function stubAiResponse(url, { modules = 3 } = {}) {
  const pack = stubPaidPackJson({ modules });
  if (String(url).includes('generateContent')) {
    return { candidates: [{ content: { parts: [{ text: JSON.stringify(pack) }] } }] };
  }
  return { choices: [{ message: { content: JSON.stringify(pack) } }] };
}
