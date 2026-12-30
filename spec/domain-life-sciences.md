# Domain Spec: Life Sciences Thread

Version 0.67. December 30, 2026. Applies to: Ontology-Driven AI Platform Prompt Specification v0.106.

This spec applies the abstract platform pattern to three related life sciences domains. It defines the domains, their object types, the links between them, the personas, the journeys the platform must support and the regulatory obligations it must meet. It is the first domain applied under section 6 of the platform spec.

The platform spec stays domain-free. Everything domain-specific lives here.

---

## 1. The Thread

The three domains form one lifecycle: from molecule, to patient, to the real world, and back.

1. **Scientific Innovation.** A molecule is designed, tested in the lab and made in a controlled process.
2. **Clinical Development.** The molecule is tested on patients in a clinical trial. Its first part, **Design and Plan**, conceives, designs and simulates each study before anyone is enrolled (section 3.4). Design and Plan is part of this domain, not a domain of its own.
3. **Safety and Regulatory.** What happens to patients is monitored, assessed and reported to regulators, during the trial and after launch.

What is learned in each domain flows back to the others. A safety signal sends scientists back to the molecule. A manufacturing deviation can explain an adverse event. The links between domains are the point of the platform.

### Terminology
Patient centricity rule: the platform never calls a person in a study a "subject". The object type is Patient. Where the study has no disease state, such as a healthy volunteer study, the interface labels the same object "participant". The label comes from the Study the person is enrolled in, not from separate code or a separate type.

### Reference grounding

Each domain is modeled on the scope of an existing Dassault Systèmes brand. The brands ground the model in real practice. The spec uses discipline names, not product names. The world carries its own look (platform spec section 3.1, Namespace): the product name Medidata LS&H Ecosystem, Medidata's approved wordmark with its white copy for dark mode, Medidata green, #007B5F, Inter, PatternFly's corner radius, the default density and translucent surfaces. Development and automated testing use the fictional seed graph in section 11. Real systems of record connect through adapters at the gateway (platform spec section 7).

| Domain | Modeled on | Core disciplines |
|---|---|---|
| Scientific Innovation | BIOVIA | Modeling and generative design, lab informatics (ELN), scientific data and registration, quality and manufacturing intelligence |
| Clinical Development | Medidata | Electronic data capture, data integration, trial management, patient experience (eConsent, eCOA, wearables) |
| Design and Plan | Medidata | Structured protocol authoring and digitization, trial simulation and forecasting from historical study data, study planning: budgets and site selection |
| Safety and Regulatory | ArisGlobal | Pharmacovigilance, regulatory information management, quality management (QMS, eTMF), medical affairs |

---

## 2. Domain: Scientific Innovation

Covers a molecule from design to manufactured batch.

### 2.1 Object types

| Type | What it is | State dimensions |
|---|---|---|
| Compound | A molecule under research | Stage: designed, synthesized, tested, candidate, retired. Registration: unregistered, registered. |
| Simulation | An in silico run predicting a compound's properties | Run: queued, running, complete, failed. Review: unreviewed, accepted, rejected. |
| Experiment | A lab experiment recorded in an electronic notebook | Record: planned, in progress, complete. Sign-off: unsigned, signed, witnessed. |
| Assay Result | A measured property from an experiment | Validity: valid, invalidated. |
| Formulation | A compound combined with other ingredients into a product | Stage: draft, under test, approved, obsolete. |
| Process | The approved way a formulation is manufactured | Status: draft, validated, superseded. |
| Batch | One manufactured lot of a formulation | Production: planned, in production, complete. Quality: pending, released, quarantined, rejected. Deviation risk: low, elevated, high. |

### 2.2 Relationships

- Simulation **predicts** Compound.
- Experiment **tests** Compound. Experiment **produces** Assay Result.
- Formulation **contains** Compound.
- Process **manufactures** Formulation. Batch **follows** Process.
- Compound **derived from** Compound (lineage of analogs).

### 2.3 Methods

| Method | On | Needs | Precondition | Effect |
|---|---|---|---|---|
| Run simulation | Compound | Model type | Compound is designed or later | Creates a Simulation in queued; the model then runs in the background. Refused until a model is connected (section 12) |
| Generate analogs | Compound | Target property | Compound has at least one accepted Simulation | Creates new Compounds in designed, linked by derived from. Refused until a generative chemistry model is connected (section 12) |
| Register | Compound | None | Compound is synthesized, unregistered | Registration: registered |
| Promote to candidate | Compound | Rationale | Stage is tested, has valid Assay Results | Stage: candidate |
| Sign experiment | Experiment | Signer | Record is complete | Sign-off: signed |
| Invalidate result | Assay Result | Reason | Result is valid | Validity: invalidated. Re-evaluates dependent promotions |
| Release batch | Batch | Reviewer | Production complete, quality pending, no open deviations | Quality: released |
| Quarantine batch | Batch | Reason | Quality is pending or released | Quality: quarantined |

---

## 3. Domain: Clinical Development

Covers a clinical trial from design to locked data.

### 3.1 Object types

| Type | What it is | State dimensions |
|---|---|---|
| Study | A clinical trial of one or more formulations, in patients or in people without the disease (for example, healthy volunteers) | Status: planned, enrolling, active, closed, locked. Phase: I, II, III. Blinding: blinded, unblinded. It also records its **reported enrollment**: how many patients have been randomized, and the date that was so (Report enrollment, section 3.3). |
| Protocol | The plan a study is conducted under: its objectives, design, eligibility and schedule of assessments. Each version is its own protocol, with its version number, primary objective, planned enrollment and the date it came into force; an amendment is a new version that amends the one before it, with a summary of what it changes | Status: draft, in review, approved, superseded. |
| Site | A hospital or clinic running the study | Status: selected, activated, closed. Payment: current, overdue. |
| Patient | A person enrolled in a study. Labeled participant in studies without a disease state (see Terminology) | Enrollment: screened, consented, randomized, completed, withdrawn. Arm: unassigned, assigned. Arm visibility: hidden, revealed. The assigned arm itself is hidden while the study is blinded (rule 2). |
| Visit | A scheduled encounter with a patient. Has the date it is scheduled for, a deadline, and why it was missed if it was | Status: scheduled, completed, missed. |
| Data Record | A captured data point (lab value, vital sign, diary entry, device reading), with its value | Entry: entered, verified. Source: site, patient, device, health record. |
| Data Query | A question raised about a Data Record | Status: open, answered, closed. |
| Adverse Event | Something harmful that happened to a patient during the study, with the site's verbatim term | Entry: entered, verified. Seriousness: non-serious, serious. Outcome: ongoing, resolved. Reporting: not reported, reported to safety, reconciled. |

### 3.2 Relationships

- Study **tests** Formulation (cross-domain).
- Study **conducted under** Protocol: the version in force. Protocol **amends** Protocol: each amendment, the version before it.
- Study **runs at** Site. Patient **enrolled in** Study. Patient **enrolled at** Site.
- Patient **receives** Batch (cross-domain, via study drug supply).
- Visit **for** Patient. Data Record **captured at** Visit.
- Data Query **raised on** Data Record.
- Adverse Event **experienced by** Patient.

### 3.3 Methods

| Method | On | Needs | Precondition | Effect |
|---|---|---|---|---|
| Consent | Patient | eConsent record | Enrollment is screened | Enrollment: consented |
| Randomize | Patient | None | Enrollment is consented, study is enrolling | Enrollment: randomized. Arm: assigned |
| Report enrollment | Study | Patients randomized, as of | Status is enrolling or later | Records both on the study, in place of the last report. On demand |
| Complete visit | Visit | None | Status is scheduled | Status: completed |
| Record missed visit | Visit | Reason | Status is scheduled | Status: missed. Records the reason |
| Record data | Visit | Value, source | Status is completed | Creates a Data Record in entered, captured at the visit, with the value |
| Record adverse event | Patient | What happened, seriousness | Enrollment is randomized or later | Creates an Adverse Event in entered, ongoing, not reported, with the site's words as its verbatim term |
| Verify data record | Data Record | None | Entry is entered, and every query on it is closed | Entry: verified (source data verification; rule 4 then applies) |
| Verify adverse event | Adverse Event | None | Entry is entered | Entry: verified (source data verification) |
| Raise query | Data Record | Question | Entry is entered | Creates a Data Query in open |
| Answer query | Data Query | Answer | Status is open | Status: answered |
| Close query | Data Query | None | Status is answered | Status: closed |
| Re-query | Data Query | Why the answer does not resolve it | Status is answered | Status: open |
| Cover a study | Assignment | Study | None | The assignment covers the study |
| Cover a site | Assignment | Site | None | The assignment covers the site |
| Report to safety | Adverse Event | A note to safety, about this event | Not reported | Creates a Safety Case (cross-domain), with the note. Reporting: reported to safety |
| Reconcile adverse event | Adverse Event | None | Reported to safety, and a Safety Case originates from it | Reporting: reconciled. The person confirms the event and its case agree: seriousness, dates and outcome (SAE reconciliation) |
| Unblind patient | Patient | Justification | Study is blinded, arm is hidden, and rule 2 allows it | Arm visibility: revealed, for this patient only. Logged with its justification |
| Lock study | Study | None | Status closed, no open Data Queries | Status: locked |
| Send protocol for review | Protocol | None | Status is draft, and no study concept's scenario uses it (rule D1, section 3.7) | Status: in review |
| Approve protocol | Protocol | Two electronic signatures (approval): a Clinical Data Manager, then a Clinical Scientist | Status is in review | Status: approved. The version it amends: superseded. Moves the studies the amended version governs to this version |
| Amend protocol | Protocol | What the amendment changes | Status is approved, and no amendment of it is in progress | Creates a Protocol in draft that amends this one, with the summary |

### 3.4 Design and Plan

Design and Plan is the part of Clinical Development where the organization decides which assets and indications to fund, and where each study is conceived, designed, planned and simulated before a single patient is enrolled. It is not a work domain of its own: its types are in Clinical Development, and so is everyone who works in it. It takes candidates from Scientific Innovation and hands designs to the studies that run them. Its object types, state dimensions and relationships are built (sections 3.5 and 3.6). Run trial simulation is built, with a reference trial model (section 3.7); its other methods are specified and not yet built (section 3.8). The model follows the design note *Authoring the Protocol as Structure* (October 31, 2026) and the product direction of November 20, 2026. Where those are silent, common industry practice fills the gap.

#### 3.4.1 Simulate the trial before it runs

An aircraft is flown in simulation long before it flies. A trial, and a whole development path, can be run the same way. A sponsor brings its study design, its budget and its plan for sites. Historical study data and models then predict how the trial will turn out before anyone is enrolled: when enrollment will finish, what it will cost, how much it will ask of patients and sites, what safety events to expect, and how likely it is to succeed. Each choice is tested in simulation while it is still cheap to change, not discovered in an amendment.

The same simulation serves three levels of decision. At the **portfolio** level, a development option's chance of technical and regulatory success, time to submission and cost help decide which assets and indications to fund. At the **program** level, options are compared: a seamless Phase II/III against separate studies, or which indication goes first. At the **study** level, study scenarios for one study are compared.

This rests on one condition: the design must be data. A protocol written only as prose cannot be simulated, so the protocol is authored as structure from the first word.

#### 3.4.2 From portfolio to study

Most of the work that decides a study happens before it is a study, and much of it before there is a program. In order:

| Stage | The question | Who does it | What comes out | In the model |
|---|---|---|---|---|
| Discovery to candidate | Which molecule is good enough to take into humans? | Computational and medicinal chemists, pharmacologists, toxicologists | A nominated candidate | Compound, Scientific Innovation |
| Portfolio decision | Is this asset, or this new indication, worth funding against everything else? | Portfolio Strategist, portfolio committee, with commercial and health economics input | Approval to form a program, or to add an indication; or a no | Opportunity, Development Option |
| Program formation | What must the product show, and by which studies? | Program Leader, with clinical development, regulatory, clinical pharmacology, biostatistics and manufacturing | A target product profile and a development plan | Program, Target Product Profile, Development Option |
| Study concept | What should this one study be? | Clinical Scientist, with a biostatistician, operations and regulatory | A short proposal reviewed by governance | Study Concept, Study Scenario |
| Synopsis and protocol | Exactly how will the study run? | Clinical Scientist, Medical Writer, Biostatistician, Clinical Operations Lead, data management | The protocol | Protocol and its design objects |

Governance gates sit between the stages: candidate selection, entry into humans, proof of concept, the start of Phase III and submission.

**Opportunity.** An opportunity is what the portfolio is deciding about. It is one of three kinds:
- a **new asset**: a candidate, or a set of analogs, from discovery;
- a **new indication** for an asset already in development;
- a **scientific question** that bears on several programs, such as how often a class of studies needs liver tests.

An opportunity evaluates the compounds it concerns, linking to Scientific Innovation. It can draft a target product profile before any program exists, because that profile also sets what discovery's candidates must achieve. It can lead to a new program, a change to an existing one, or nothing; a no is still a result worth keeping.

**Development option.** A development option is one path to an opportunity's or a program's goal: the study concepts it would run and in what order. Each option is simulated as a whole for its chance of technical and regulatory success, its time to submission and its development cost. Options are compared, and one is selected.

**Study concept.** A study concept keeps its industry meaning: a short proposal for one study, reviewed by governance before a protocol is written. It holds the rationale, the objectives, the population and the design outline. It is proposed for an opportunity or a program, and it holds its own study scenarios and outcome targets. When governance approves it, it becomes a Study, which begins from its selected scenario. Investigator-initiated study proposals, which outside investigators submit to medical affairs, are a separate workflow and not modelled yet (section 12).

#### 3.4.3 Four spaces

| Space | What happens there | Where it lives |
|---|---|---|
| Protocol authoring | A protocol is brought in, either digitized from an existing document or written in the structured authoring tool. Either way it becomes the source of truth as structured objects that map to CDISC USDM and ICH M11. | Every Protocol, inside a study scenario or governing a study |
| Trial simulation | Parameters and assumptions are entered, and a study scenario is simulated many times to predict outcomes. | Every study scenario |
| Portfolio | Opportunities and their development options, simulated and compared, with the compounds from discovery they would develop. | Opportunities, inside or outside a program |
| Study concept | One proposed study, explored in as many study scenarios as it needs before governance review. | Inside an opportunity or a program |

**Protocol authoring.** Contributors work how they already work. A statistician writes directly in the structured protocol, a safety lead imports a Word file, a clinical scientist pastes from a Google Doc. Every path lands in the same structure. Imported content is a proposal until someone confirms how it maps to protocol objects. The medical writer stays accountable for the whole protocol, and their work moves from merging pieces to judging them. Data management, clinical operations and site-facing teams see the protocol from its first draft and comment on its objects while change is still cheap. When a version is approved, the EDC build, the schedule of activities, budgets and site plans draw on the same objects, so nothing is retyped.

**Trial simulation.** A trial simulation runs on a study scenario as it stood at one moment. The platform keeps every object's history (platform spec section 3.2), so the moment identifies exactly what was simulated. The simulation records its assumptions, such as recruitment rate, screen failure rate, dropout rate and the assumed treatment effect with its source. It runs thousands of virtual trials and produces forecasts: one per outcome measure, each a median with a range. Each forecast is measured against the outcome target for that measure, if one is set. Once the scenario changes, the forecasts are out of date, and a new simulation is needed for a fair comparison.


#### 3.4.4 The study scenario

A **study scenario** is one possible approach to a study. It is named apart from other uses of "scenario" across the company. It has three elements, which are worked on together because each moves the others:

1. **Protocol.** The structured study design.
2. **Study budget.** The cost of the scenario, or a ceiling set first as a constraint the design must meet.
3. **Site selection.** A list of proposed sites, each with its country, expected enrollment and start-up time.

Nothing inside a scenario has to come first. A team with a protocol in hand starts there; a team constrained by budget or by sites sets that first.

**How the three move each other.** Each element constrains the other two, which is why they are worked on together and simulated as one:

| Change | Moves | How |
|---|---|---|
| Protocol → sites | Which sites can take part | An assessment that needs equipment, such as hand MRI, rules out proposed sites without it. Tighter eligibility lowers how many screened patients each site randomizes |
| Protocol → budget | Cost per patient | Every assessment at every planned visit has a cost; more visits, costlier procedures and more patients raise the total. Screening failures cost too |
| Sites → budget | Site cost | Each site costs to start up and to keep running each month it is active, so more sites, slower activation and longer enrollment cost more |
| Sites → protocol | What the design can ask | A country mix whose sites lack equipment, or whose standard of care differs, pushes the design toward procedures those sites can do |
| Budget → protocol and sites | What the study can afford | A ceiling bounds the visits, procedures and modalities the study can carry, and the number and kind of sites. When a scenario is over its ceiling, the simulation names the assessments and sites driving the cost |

A narrower eligibility criterion shrinks the patient pool and the sites that can fill it. An added visit raises the cost per patient and the burden on patients and sites. A cheaper country mix may change the comparator, the visits or the labs. Dropping a costly modality can bring a scenario under its ceiling and open it to sites that could not run it.

**Simulating a study scenario.** A trial simulation takes the three elements as they stand at one moment, as the design variables, and adds the assumptions the person gives. The person chooses the outcome measures they care about. The simulation runs many virtual trials and returns one forecast per chosen measure, as a median with a 10th to 90th percentile range, each measured against the outcome target for that measure, if one is set. Running a new simulation makes the scenario's earlier forecasts out of date (rule D2).

| Measure | What it tells | Unit | Reference model |
|---|---|---|---|
| Last patient in | When enrollment finishes, from the first site's activation | months | Yes |
| Total cost | Patient, screening and site costs together, against the budget's ceiling | million USD | Yes |
| Probability of success | The chance the primary analysis succeeds at the assumed effect | percent | Yes |
| Serious adverse events | How many serious adverse events to expect across the study | events | Yes |
| Patient burden | Time each patient spends on site over the study | hours per patient | Yes |
| Site burden | Coordinator time each active site spends on study visits | hours per site per month | Yes |
| Probability of technical and regulatory success, time to submission, development cost | Portfolio measures, for a development option's sequence of studies | percent, years, million USD | No |

Other measures sponsors track, to add as models support them: screen failure rate, dropout and retention, time to first patient in, site activation time, enrollment diversity against a diversity action plan, protocol deviations, data query rate and the likelihood of an amendment.

**The reference trial model.** Until a sponsor's validated models are connected, the platform ships a reference model (platform spec section 3.4, Model runs). It is transparent and reproducible, it reads only the scenario's own objects and the person's assumptions, and every result says it is a reference model, not validated for decisions about real studies. It runs 2,000 virtual trials with a fixed seed, so the same scenario and assumptions give the same forecasts.

- **Sites that can take part.** A proposed site that is not rejected takes part unless it lacks equipment an assessment in the protocol needs. Each excluded site raises a design signal about it. A proposed site stands for one named site or for a group of similar sites in its country, as many as its site count.
- **Enrollment.** Each site screens patients at its expected rate per month and randomizes those who pass screening, at one minus the screen failure rate. Following the Poisson-gamma recruitment model (Anisimov and Fedorov, 2007), each virtual trial draws each site's rate from a gamma distribution around its expected rate, and its activation from within 20 percent of its expected days. Patients then arrive as a Poisson process, week by week, until the protocol's planned enrollment is randomized. Last patient in is the month that happens, counted from the first activation; a trial that has not finished in 10 years counts as 120 months.
- **Cost.** Per patient: the cost of every assessment at every planned visit it is performed at. Screening: each screened patient's assessments at the first planned visit, with screened patients the planned enrollment divided by one minus the screen failure rate. Sites: each site's start-up cost, and its monthly cost from its activation until the last patient's last visit, the planned enrollment's last patient in plus the last planned visit's study day. The study budget's total is set to the median, and its fit to within or over its ceiling.
- **Probability of success.** Each virtual trial randomizes the planned enrollment to the arms by their allocation, draws responders in each arm from the assumed response rates, with patients who drop out counted as non-responders (the composite strategy of the seed's estimand), and tests the difference with a two-sided test at the 5 percent level. The probability is the share of virtual trials that succeed in the right direction.
- **Serious adverse events.** Patient-years of exposure, the planned enrollment over the last planned visit's study day with dropouts contributing half, times the assumed rate per 100 patient-years, drawn as a Poisson count in each virtual trial.
- **Patient burden.** The minutes of every assessment at every planned visit, in hours.
- **Site burden.** All patients' hours on site, spread over the months each taking-part site is active.

A study scenario lives in a study concept or in a study, never both. People build several scenarios, often by copying one and changing a single lever, then simulate each and compare their forecasts side by side. The best is selected. When a study concept is approved, its selected scenario is copied into the new study as the study's baseline, so the study concept keeps its full history. A study can also run scenarios of its own, for example to test a change before an amendment.

The forecasts are what make a scenario comparable. Historical study data turn them from a calculation into advice. They hold real enrollment rates, startup times, amendment patterns and visit burden, so a simulation can flag the criterion or procedure that caused trouble in similar studies. That flag reaches the author as a **design signal** on the object that causes it. The author still decides, now with evidence.

#### 3.4.5 What a design must decide

The protocol objects carry these decisions, which follow ICH M11 and the CDISC Unified Study Definitions Model (USDM). The platform checks a design for gaps against them.

| Decision | What it settles | Objects | Practice it follows |
|---|---|---|---|
| Objectives and endpoints | Primary, secondary and exploratory questions, and the variable that answers each | Objective, Endpoint | ICH E8(R1), E9 |
| Estimands | For each primary objective, exactly what effect is estimated: treatment, population, variable, how intercurrent events (such as rescue medication or stopping treatment) are handled, and the population-level summary | Estimand | ICH E9(R1) |
| Population and eligibility | Who the study is for, as inclusion and exclusion criteria, each testable at screening | Population, Eligibility Criterion | ICH E8(R1), E17 |
| Arms and interventions | Investigational product, dose and regimen, comparator or placebo, background therapy, allocation | Arm, Intervention | ICH E10 |
| Visits and assessments | The visit schedule with its windows, and the procedures and measurements at each, with their burden and cost | Planned Visit, Assessment | ICH M11, USDM |
| Sample size and analysis | Power, effect size, dropout, the non-inferiority margin, multiplicity, interim analyses | Trial Simulation assumptions; the statistical analysis plan | ICH E9 |

The schedule of activities is a view of planned visits and their assessments, not an object of its own. The protocol document is a view too: one source with two faces, a readable document and a connected model.

Phase changes what dominates a design. Phase I studies are first-in-human, with single and multiple ascending doses, often in healthy volunteers (participants, by the Terminology rule), and a starting dose justified from nonclinical results. Phase II studies are proof of concept and dose-ranging in patients. Phase III studies are confirmatory: powered for the primary estimand, multi-regional, with a diversity action plan where one is required.

#### 3.4.6 Built for now, and what is left out

- **Protocol** is the existing type: the versioned, signed record. A protocol version being authored is a Protocol in draft. Its design objects are part of it.
- **Contributor and Comment are platform concerns, not domain types.** A contributor is a person with roles (platform spec section 3.3). Comments and design signals should share one annotation model attached to any object; the platform spec does not have one yet (section 12).
- **Trial Simulation is named apart from Simulation**, the in silico compound run in Scientific Innovation. **Design Signal is named apart from Signal**, the safety signal in section 4. **Planned Visit is named apart from Visit**, a patient's actual encounter, which is scheduled from it.
- **Sample size** is a trial simulation output (probability of success) and its assumptions, not a separate object.
- **Clinical supply, risk-based quality and feasibility surveys** are part of planning in practice but not part of a study scenario yet (section 12).

### 3.5 Design and Plan object types

| Type | What it is | State dimensions |
|---|---|---|
| Program | Groups research at the organizational level, such as the development of one candidate. Persists across opportunities, study concepts and studies | Status: active, on hold, discontinued. |
| Target Product Profile | The labeling a program aims for: indication, and its target and minimum efficacy and safety claims | Status: draft, endorsed, superseded. |
| Opportunity | A portfolio or asset opportunity: a new asset from discovery, a new indication, or a scientific question across programs. Inside or outside a program | Status: exploring, recommended, pursued, parked, not pursued. Kind: new asset, new indication, scientific question. |
| Development Option | One path to an opportunity's or program's goal: the study concepts it would run, in order, simulated together | Status: draft, selected, set aside. |
| Study Concept | A short proposal for one study, reviewed by governance before a protocol is written | Status: draft, in review, approved, parked, rejected. |
| Study Scenario | One possible approach to a study concept or a study: a protocol, a study budget and a site selection, worked on together and simulated as one | Status: draft, selected, set aside. |
| Population | Who a study is for, defined by its eligibility criteria | None |
| Objective | A question a study asks | Level: primary, secondary, exploratory. |
| Estimand | The precise treatment effect an objective targets, with its five ICH E9(R1) attributes | Completeness: incomplete, complete. |
| Endpoint | How an objective is measured | Type: efficacy, safety, pharmacokinetic, patient-reported. |
| Eligibility Criterion | One inclusion or exclusion rule, with the data that tests it at screening | Kind: inclusion, exclusion. Testability: testable, needs data. |
| Arm | A planned treatment group, with its allocation | Role: experimental, active control, placebo control. |
| Intervention | A drug, device or comparator given in an arm, with its dose and regimen | None |
| Planned Visit | A point in the study timeline, with its study day and window. Each patient's Visit is scheduled from one | None |
| Assessment | A procedure or measurement, with its cost per visit and time on site | Purpose: endpoint, eligibility, safety, regulatory, none recorded. Burden: low, moderate, high. |
| Study Budget | The cost of a study scenario, in millions of US dollars, with its ceiling | Status: draft, approved. Fit: within ceiling, over ceiling. |
| Site Selection | The proposed sites of a study scenario | Status: draft, approved. |
| Proposed Site | A site proposed in a site selection, with its country, patients per month and days to activate | Status: proposed, shortlisted, rejected. |
| Trial Simulation | A simulation of a study scenario, or of a development option's sequence of studies, as it stood at one moment, run many times under stated assumptions | Run: queued, running, complete, failed. |
| Forecast | One predicted outcome of a trial simulation, as a median with a 10th to 90th percentile range | Currency: current, out of date. Measure: last patient in, probability of success, total cost, serious adverse events, patient burden, site burden, probability of technical and regulatory success, time to submission, development cost. Against target: met, missed, no target. |
| Outcome Target | What success means for an opportunity, a study concept or a study on one measure, as a threshold the forecast must be at most or at least | Status: proposed, agreed. Measure: last patient in, probability of success, total cost, serious adverse events, patient burden, site burden, probability of technical and regulatory success, time to submission, development cost. |
| Contribution | Protocol content a contributor authored or imported, with where it came from | Mapping: proposed, confirmed. |
| Design Signal | What historical study data show about a design or plan object | Status: raised, acknowledged, dismissed. |
| Decision | A recorded choice on an opportunity, study concept or study: pursue, park or stop it, select a development option or study scenario, approve a baseline. With its rationale and date | Kind: pursue, park, stop, select, approve baseline. |

### 3.6 Design and Plan relationships

- Opportunity **informs** Program. Opportunity **evaluates** Compound (cross-domain). Program or Opportunity **aims at** Target Product Profile. Program **develops** Compound (cross-domain). Study **belongs to** Program.
- Development Option **is an option for** Opportunity or Program. Development Option **plans** Study Concept. Study Concept **is proposed for** Opportunity or Program. Study Concept **informs** the Study it became.
- Study Scenario **explores** Study Concept or Study: its one parent. Study Scenario **uses** one Protocol, one Study Budget and one Site Selection. Study **began from** Study Scenario: its baseline.
- Trial Simulation **simulates** Study Scenario or Development Option. Forecast **comes from** Trial Simulation. Forecast **is measured against** Outcome Target. Outcome Target **sets success for** Opportunity, Study Concept or Study.
- Population, Objective, Arm, Intervention, Planned Visit and Assessment are **specified in** Protocol. Eligibility Criterion **defines** Population. Estimand **is the estimand of** Objective. Endpoint **measures** Objective. Endpoint **requires** Assessment. Assessment **performed at** Planned Visit. Intervention **given in** Arm. Intervention **administers** Formulation (cross-domain). Visit **scheduled from** Planned Visit.
- Proposed Site **proposed in** Site Selection. Proposed Site **proposes** Site.
- Contribution **contributes to** Protocol. Design Signal **is about** an Eligibility Criterion, Assessment, Planned Visit, Objective, Endpoint, Proposed Site or Study Budget. Decision **decides on** Opportunity, Study Concept or Study, and **chooses** a Development Option or Study Scenario.
- Eligibility Criterion **justified by** Assay Result or Safety Case (cross-domain).

**Where each object lives.** Containment decides navigation (platform spec section 5.1, Entry types). Only Programs and Opportunities are entry types of Design and Plan; every other type is part of something and opens inside it:

| Starting from | You reach |
|---|---|
| Opportunity | its target product profile, development options, study concepts, outcome targets and decisions, and the compounds it evaluates |
| Program | its target product profiles, development options and study concepts, and the opportunities and studies tied to it |
| Development Option | its trial simulations, and the study concepts it plans |
| Study Concept (or Study) | its study scenarios, outcome targets and decisions |
| Study Scenario | its study budget and site selection (both part of it), its protocol (shared with the study it may seed) and its trial simulations |
| Trial Simulation | its forecasts |
| Site Selection | its proposed sites |
| Protocol | its population, objectives, arms, interventions, planned visits, assessments and contributions |
| Population, Objective | eligibility criteria; endpoints and the estimand |
| Any design or plan object | the design signals about it |

### 3.7 Design and Plan methods

Built, and read by the conformance tests like sections 2.3, 3.3 and 4.3:

| Method | On | Needs | Precondition | Effect |
|---|---|---|---|---|
| Run trial simulation | Study Scenario | Outcome measures (many, of one study), screen failure rate, dropout rate, response on control and on treatment, serious adverse events per 100 patient-years | Its protocol has a planned enrollment and planned visits, and its site selection proposes a site that is not rejected | Runs the reference trial model in the background (section 3.4.4): creates a Trial Simulation and a Forecast for each chosen measure, against its target; sets the study budget's total and fit; makes earlier forecasts out of date; raises a Design Signal on each proposed site that cannot perform an assessment the protocol needs |
| Compare study scenarios | Study Scenario | A set of 2 to 4 study scenarios with the same parent (platform spec 5.4, Acting on a set); the chosen scenario, from the set; rationale | Each is a draft or selected | Shows the set side by side, each scenario's current forecasts by measure against their targets (Compare and decide). The chosen scenario: selected; the others: set aside. Creates a Decision to select, choosing it and decided on their parent, with the rationale and the date. Its commit button reads Select, and "Select SSC-3" once one is chosen: it selects a scenario and records the decision; it does not yet create a study, which is a later method (section 3.8) |

### 3.8 Design and Plan methods to come

**Specified, not yet built.** These are the methods that act on the objects above. The conformance tests read sections 3.1 to 3.7 and not this table. Several need the platform spec first (section 12): a deep copy for Copy study scenario and Approve study concept, a connected model for Import protocol, and for Run development simulation a portfolio model. Until a model is connected, the gateway refuses those methods, as it refuses Run simulation.

| Method | On | Needs | Precondition | Effect |
|---|---|---|---|---|
| Raise opportunity | Compound | Name, kind, rationale | The compound is a candidate, or an analog of one | Creates an Opportunity in exploring that evaluates the compound (on demand). Discovery's hand-over to the portfolio |
| Raise question | Program | Name, rationale | None | Creates an Opportunity in exploring, a new indication or a scientific question, that informs the program (on demand) |
| Add development option | Opportunity | Name, summary | Status is exploring | Creates a Development Option in draft for the opportunity |
| Propose study concept | Development Option | Name, rationale | Status is draft | Creates a Study Concept in draft, proposed for the option's opportunity or program, that the option plans |
| Run development simulation | Development Option | Assumptions, with their sources | It plans at least one study concept | Runs in the background: creates a Trial Simulation of the option and its forecasts of probability of technical and regulatory success, time to submission and development cost, from historical program data |
| Compare development options | Development Option | Other options for the same opportunity or program | Each has current forecasts | Shows their forecasts side by side, against the outcome targets (Compare and decide) |
| Select development option | Development Option | Rationale | Status is draft, with current forecasts | Status: selected. Records a Decision. The opportunity: recommended |
| Pursue opportunity | Opportunity | Program name, or the program it changes | Status is recommended | Status: pursued. Creates a Program that develops its compounds, or adds to the program it informs, carrying its target product profile and selected option. Records a Decision |
| Park opportunity | Opportunity | Reason | Status is exploring or recommended | Status: parked. Records a Decision |
| Stop opportunity | Opportunity | Reason | Status is exploring, recommended or parked | Status: not pursued. Records a Decision |
| Set outcome target | Study Concept | Measure, comparison, threshold, unit | Status is draft | Creates an Outcome Target in proposed for the study concept |
| Agree outcome target | Outcome Target | None | Status is proposed | Status: agreed |
| Create study scenario | Study Concept | Name | Status is draft | Creates a Study Scenario in draft that explores it, with an empty draft protocol, study budget and site selection |
| Copy study scenario | Study Scenario | What the copy changes | Its parent is a study concept in draft, or a study | Creates a Study Scenario in draft with copies of its protocol, study budget and site selection |
| Import protocol | Protocol | A file or text | Status is draft | Into a protocol that already exists: a connected model recognizes sections and proposes the objects in them, as a Contribution in proposed. A new protocol is digitized by its starting point instead (section 3.9) |
| Confirm mapping | Contribution | Corrections | Mapping is proposed | Mapping: confirmed. Creates or updates the protocol objects it maps to (rule D11) |
| Add objective | Protocol | Statement, level | Status is draft | Creates an Objective specified in the protocol |
| Define estimand | Objective | Treatment, population, variable, intercurrent events, summary | Level is primary | Creates the Estimand of the objective. Completeness: complete when all five are given |
| Add eligibility criterion | Population | Criterion, kind, tested by | Its protocol is draft | Creates an Eligibility Criterion that defines the population |
| Add assessment | Planned Visit | Name, purpose, cost per visit, time on site | Its protocol is draft | Creates an Assessment performed at the visit |
| Propose site | Site Selection | Site, country, patients per month, days to activate | Status is draft | Creates a Proposed Site in proposed |
| Set budget ceiling | Study Budget | Ceiling | Status is draft | Records the ceiling. Fit follows the latest forecast of total cost |
| Set aside study scenario | Study Scenario | Reason | Status is draft | Status: set aside |
| Acknowledge design signal | Design Signal | None | Status is raised | Status: acknowledged |
| Dismiss design signal | Design Signal | Why | Status is raised | Status: dismissed (rule D9) |
| Send study concept for review | Study Concept | None | Status is draft, and a study scenario is selected | Status: in review |
| Approve study concept | Study Concept | Electronic signature (approval), study name | Status is in review | Status: approved. Creates a Study in planned, informed by the study concept and belonging to its program, that began from a copy of the selected scenario. Records a Decision |
| Park study concept | Study Concept | Reason | Status is draft or in review | Status: parked. Records a Decision |
| Reject study concept | Study Concept | Reason | Status is in review | Status: rejected. Records a Decision |

**Rules for Design and Plan.** These become numbered rules in section 7 as their methods are built. One is built already: a protocol used by a study concept's scenario cannot be sent for review (D1, a precondition of Send protocol for review).

- **D1. Exploration stays with the study concept.** A study scenario has one parent. A study concept's protocols cannot be sent for review; approving the study concept copies its selected scenario into the new study, so the study concept's history never changes.
- **D2. Changes make forecasts out of date.** Any change to a scenario's protocol, budget or site selection, or to an option's study concepts, after a simulation's moment makes its forecasts out of date, and a new simulation does too. A comparison shows only current forecasts; a scenario with none reads as not simulated.
- **D3. Every assessment has a reason.** An assessment with no recorded purpose is flagged as burden without evidence, and needs a justification to stay.
- **D4. Estimands before review.** A protocol version cannot be sent for review until every primary objective has a complete estimand.
- **D5. Testable eligibility.** Each eligibility criterion names the data that tests it at screening.
- **D6. Traceable assumptions.** Each simulation assumption records its source.
- **D7. Starting dose from evidence.** A first-in-human protocol links its starting dose to the nonclinical results that justify it (NOAEL or MABEL).
- **D8. Budget ceiling.** When a forecast puts a scenario over its budget ceiling, the platform names the objects driving the gap.
- **D9. History advises, the author decides.** Design signals never block a method. Dismissing one records why.
- **D10. The medical writer is accountable.** A protocol version is sent for review by its medical writer, who cannot be its only approver (as rule 5).
- **D11. Imports are proposals.** Objects proposed from an imported protocol are drafts until a person confirms the mapping (as rule 6).
- **D12. The portfolio decides from evidence.** An opportunity is recommended only through a selected development option with current forecasts, and pursued only once recommended. Every pursue, park or stop records its rationale.
- **D13. Governance approves study concepts.** The person who prepares a study concept cannot approve it (as rule 5).

**Journeys for Design and Plan.** These run once their methods are built.

- **J7. From discovery to a funded asset.** Computational Chemist, then Portfolio Strategist and Program Leader. Continues J2: discovery designs two analogs with lower predicted liver exposure, and raises an opportunity from them. The strategist drafts a target product profile and agrees a target for the chance of success. The program leader adds two development options, a follow-on asset and no follow-on, and proposes a first-in-human study concept for the first. Run development simulation forecasts a 14 percent chance of technical and regulatory success, 6.5 years to submission and 310 million US dollars. Compare shows both options against the target. The strategist selects one and recommends the opportunity, and the portfolio committee pursues it as a new program.
- **J4. From study concept to study.** Clinical Scientist, with the Biostatistician, the Medical Writer and the Clinical Operations Lead. The VELOCITY-3 study concept is being explored under the program, with agreed targets for last patient in and probability of success. The scientist creates a study scenario and imports last year's synopsis, and the medical writer confirms the proposed objects. The biostatistician defines the primary estimand. The operations lead proposes sites and sets a budget ceiling. A trial simulation forecasts the last patient in at 23 months against a 20-month target, and the budget over its ceiling. It raises design signals on an exclusion criterion and on hand MRI. The scientist copies the scenario twice, changing one lever each time, and simulates both. Compare shows all three against the targets. The scientist selects one and sends the study concept for review; once governance approves it, the new study begins from that scenario.
- **J5. Testing an amendment before making it.** Clinical Operations Lead, then Clinical Scientist. A running study creates a scenario that uses its draft amendment and simulates it against the baseline. The scientist selects it, and the amendment goes for review.
- **J6. From a confirmed safety signal to a design change.** Continues J2. A confirmed Signal reaches the study's design through Formulation and Intervention. The scientist adds liver function tests in a study scenario, simulates the added burden and cost, and amends the protocol.

**Regulatory obligations for Design and Plan.**

| Obligation | What the platform must do |
|---|---|
| Quality by design (ICH E8(R1)) | Record the critical-to-quality factors of each design |
| Statistical principles and estimands (ICH E9, E9(R1)) | Hold estimands as structured objects, and trace simulation assumptions to their sources |
| Choice of control group (ICH E10) | Record each control arm and its justification |
| Good clinical practice (ICH E6(R3)) | Risk-proportionate design, with every design decision logged with who made it and why |
| Structured protocol (ICH M11; CDISC USDM) | Export a protocol version as an M11 protocol and as USDM data |
| Multi-regional trials (ICH E17) | Record regional enrollment and consistency assumptions |
| Diversity action plans (FDA, under FDORA 2022) | Record enrollment goals by demographic group where a plan is required |
| Models used for decisions | Each simulation model is validated for its intended use, and every forecast records the model and data it came from (platform spec section 7) |

---

### 3.9 Design and Plan skills

Built, and read by the conformance tests. A skill is this sponsor's know-how for a method (platform spec 3.3, Skills): it proposes, and the person decides. Each is version 1.0, approved on November 23, 2026, except Start a protocol, which is version 2.0, approved on December 29, 2026. Each may be used by every role that may run its method.

| Skill | Serves | Owner | Proposes | Reference procedure |
|---|---|---|---|---|
| Simulation assumptions | Run trial simulation | Biostatistician | Screen failure rate, dropout rate, response on control, response on treatment, serious adverse events per 100 patient-years | Reuses the values recorded on the most recent trial simulation of the scenario, or else of another scenario of the same study concept, and cites it |
| Recommend a study scenario | Compare study scenarios | Clinical Operations Lead | The scenario to select | Ranks the set by its comparison: fewest forecasts that miss their target first, then fewest forecasts missing; recommends none on a tie |
| Start a protocol | Create | Medical Writer | How to begin a new protocol: upload and digitize a document, or create one from a template or from scratch | None. It names starting points (platform spec 3.3) |

**Their instructions,** in short. The full text is kept with each skill's declaration.

- **Simulation assumptions.** Start from the most recent simulation of this scenario or of its study concept's other scenarios. Adjust for what this scenario changes, as its stated change, its protocol's eligibility and schedule and its sites say, and say why for every value. Ground each value in prior simulations, design signals and the protocol, and name the source. Keep each rate within what is plausible for the indication, and say which assumptions rest on weak evidence. The person chooses the outcome measures; the skill does not.
- **Start a protocol.** A protocol is uploaded or created. Uploading digitizes an existing protocol or synopsis: its objectives, endpoints, estimands, population, criteria, arms, interventions, visits and assessments are read into structure and proposed for review. Creating begins from one of the sponsor's approved protocol templates or from scratch, in the protocol authoring tool. Whichever way it begins, it is a draft the people named for it shape and review.
- **Recommend a study scenario.** Weigh each scenario's current forecasts against the study concept's agreed targets first and its proposed targets second; then the budget's fit against its ceiling and the design signals raised. Prefer a scenario that meets every agreed target. Name what each scenario gives up, and, when two are close, what would change the recommendation. Never write the decision's rationale: that is the person's.

So that simulation assumptions can be reused, a trial simulation records every assumption as a number: screen failure rate, dropout rate, response on control and on treatment, and serious adverse events per 100 patient-years, as well as the assumed effect in words.


#### Protocol templates

Built, and read by the conformance tests. Each is a template of a Protocol (platform spec 3.3, Starting points): a sample written for this template from common practice (ICH M11, E8, E9(R1) and E10), not a sponsor's own, owned by the Medical Writer, version 1.0, approved on December 29, 2026. Its blanks are filled in wherever they appear.

| Template | For | Blanks | Brings |
|---|---|---|---|
| Confirmatory, placebo-controlled | A phase III, randomized, double-blind, parallel-group study of one dose against placebo | Investigational product, Condition, Primary measure | 1 population, 3 objectives, 4 endpoints, 1 estimand, 8 eligibility criteria, 2 arms, 2 interventions, 7 planned visits, 7 assessments |
| Dose finding | A phase II, randomized, double-blind study of three doses against placebo, to choose the dose to confirm | Investigational product, Condition, Primary measure | 1 population, 3 objectives, 4 endpoints, 1 estimand, 7 eligibility criteria, 4 arms, 4 interventions, 6 planned visits, 7 assessments |
| First in human | A phase I study of single, then repeated, rising doses in healthy participants, for safety and pharmacokinetics | Investigational product | 1 population, 3 objectives, 4 endpoints, 1 estimand, 7 eligibility criteria, 3 arms, 3 interventions, 6 planned visits, 6 assessments |

**The protocol authoring tool** is the sponsor's structured authoring tool (section 3.4.3). It is not connected yet, so creating a protocol names it where it would open, and the protocol is completed in the platform's own form.

**A sample to upload.** `templates/life-sciences/examples/sample-protocol-synopsis.pdf` is an invented synopsis, for trying Upload a protocol. Reading it needs a connected model.

### 3.10 Measures and observations

Built (platform spec 3.2, Measures and observations). Clinical Development adopts the platform's Dataset, Dataset Version and Data Point types; Clinical Data Management (`domain-clinical-data-management.md`) describes the rest.

| Measure | Components | Plausible range | Terminology |
|---|---|---|---|
| Blood Pressure | Systolic blood pressure, mmHg, a number; diastolic blood pressure, mmHg, a number | Systolic 60 to 250; diastolic 30 to 150 | NCIt C54706 (Blood Pressure), C25298 (Systolic Blood Pressure), C25299 (Diastolic Blood Pressure). LOINC codes are to be checked at their source (section 12) |

- **Bound to SDTM VS.** A vital signs dataset in SDTM holds blood pressure as rows: systolic where the test code is SYSBP and diastolic where it is DIABP, the value in the standardized numeric result and its unit beside it. Each row names its patient by identifier and its visit by name.
- **Expected at a completed visit** of a patient, for each measure of each assessment performed at the planned visit the visit was scheduled from. A visit not yet completed, or missed, expects nothing; a missed visit is already work of its own.
- **Data points.** A data point is either **missing**, an expected observation the dataset version does not hold, or **not allowed**, a value its component's shape does not allow, such as a systolic pressure of 310 or one in kPa. Its status is open until the site explains or corrects it, which the methods of section 3.8 and data queries will carry; for now it is recorded and counted.
- **Who checks.** The Clinical Data Manager checks a dataset version against its measures, an on-demand method, and watches the data points it finds on Home.

---

## 4. Domain: Safety and Regulatory

Covers patient safety and regulatory obligations, during trials and after launch.

### 4.1 Object types

| Type | What it is | State dimensions |
|---|---|---|
| Safety Case | One report of an adverse reaction in one patient. Has a date of receipt, one or more coded reactions, and a narrative once one is accepted | Workflow: received, triaged, assessed, reported, closed. Seriousness: non-serious, serious. Expectedness: expected, unexpected. Causality: unassessed, unrelated, possible, probable. |
| Product | A marketed or investigational product | Status: investigational, approved, withdrawn. |
| Signal | A possible new risk detected across many cases: one reaction, for one product | Status: detected, under evaluation, confirmed, refuted. |
| Submission | A regulatory filing to an authority. Records who prepared it and its due date | Status: draft, in review, submitted, acknowledged. |
| Quality Event | A deviation, complaint or audit finding | Status: open, investigating, CAPA assigned, closed. Severity: minor, major, critical. |
| CAPA | A corrective and preventive action | Status: planned, in progress, effective, ineffective. |
| Medical Inquiry | A question from a clinician or patient about a product | Status: received, answered, closed. |

### 4.2 Relationships

- Safety Case **originates from** Adverse Event (cross-domain) or **originates from** Medical Inquiry.
- Safety Case **concerns** Product. Product **is** Formulation (cross-domain).
- Safety Case **may involve** Batch (cross-domain).
- Signal **aggregates** Safety Case. Signal **concerns** Product.
- Submission **reports** Safety Case or Signal.
- Quality Event **raised on** Batch (cross-domain). CAPA **resolves** Quality Event.
- Safety Case **duplicate of** Safety Case.

### 4.3 Methods

| Method | On | Needs | Precondition | Effect |
|---|---|---|---|---|
| Triage | Safety Case | Seriousness, expectedness | Workflow is received | Workflow: triaged. Sets seriousness and expectedness |
| Flag duplicate | Safety Case | Candidate case | Neither case is closed | Links the two by duplicate of. A suggestion until a human confirms (rule 6) |
| Assess | Safety Case | Causality | Workflow is triaged | Workflow: assessed |
| Generate narrative | Safety Case | None | Workflow is triaged or later | A connected model drafts the case narrative from the case, the event or inquiry it originates from, its product and any batch it may involve, as far as the person may read them. Accepting the draft, as written or edited, sets the case's narrative (rule 6) |
| Merge duplicate | Safety Case | Target case | Cases are linked by duplicate of | Merges into target. Source workflow: closed |
| Prepare expedited report | Safety Case | None | Assessed, serious, unexpected, possible or probable, and no submission reports it yet | Creates a Submission in draft, prepared by the person, due 15 days after the case was received (rule 1) |
| Close case | Safety Case | None | Workflow is reported, or assessed and no expedited report is required | Workflow: closed |
| Send for review | Submission | Reviewer | Status is draft | Status: in review |
| Submit | Submission | Approver | Status is in review | Status: submitted. Each Safety Case it reports moves to Workflow: reported |
| Run signal detection | Product | None | Product has Safety Cases | Runs in the background: a disproportionality analysis of the product's cases by reaction (rule 7). Creates a Signal in detected, concerning the product, for the reaction and aggregating its cases, for each reaction that meets rule 7 and has no Signal on the product yet |
| Evaluate signal | Signal | None | Status is detected | Status: under evaluation |
| Confirm signal | Signal | Rationale | Under evaluation | Status: confirmed. Suggests follow-up in other domains |
| Refute signal | Signal | Rationale | Under evaluation | Status: refuted |
| Open quality event | Batch | Description, severity | None | Creates a Quality Event in open |
| Start investigation | Quality Event | Investigator | Status is open | Status: investigating |
| Assign CAPA | Quality Event | Owner, action | Status is investigating | Creates a CAPA in planned. Status: CAPA assigned |
| Start CAPA | CAPA | None | Status is planned | Status: in progress |
| Record CAPA outcome | CAPA | Outcome, evidence | Status is in progress | Status: effective or ineffective. If ineffective, its Quality Event returns to investigating |
| Close quality event | Quality Event | None | Status is CAPA assigned and its CAPA is effective | Status: closed |


---

## 5. Cross-Domain Links

These links are the main proof that domains connect through the graph, not through special code.

| Link | From | To | Why it matters |
|---|---|---|---|
| tests | Study | Formulation | A trial is anchored to what the lab designed |
| receives | Patient | Batch | A patient can be traced to the exact lot they took |
| originates from | Safety Case | Adverse Event | A trial adverse event becomes a safety case without re-entry |
| is | Product | Formulation | The safety view and the lab view are the same thing |
| may involve | Safety Case | Batch | A safety problem can be traced to manufacturing |
| raised on | Quality Event | Batch | Quality and manufacturing share one record of a lot |
| develops | Program | Compound | A program is anchored to the candidate it develops |
| administers | Intervention | Formulation | Each arm of a design traces to what was designed and made |
| justified by | Eligibility Criterion | Assay Result or Safety Case | Why a criterion exists is in the graph, not in someone's memory |

A confirmed Signal on a Product also reaches back into design: through its Formulation to the Interventions that administer it, then to their Arms, Protocols and Studies (journey J6).

Confirming a Signal on a Product lets agents traverse back to the Formulation, its Compound and its Batches. Nothing in the code knows this path. It exists because the links exist.

---

## 6. Personas

These are the domain's canonical roles (platform spec section 3.3). Each Can and Cannot column is the role's default permissions: a starting point each organization may vary. A person may hold several of these roles. The Works mainly in column sets the role's work domains, which decide its navigation (platform spec section 5.1); the first named is the one it is mainly in, which groups it in Profile's list of people. The external agent and the CRO Data Manager are mainly in Clinical Development.

| Persona | Works mainly in | Goal | Can | Cannot |
|---|---|---|---|---|
| Computational Chemist | Scientific Innovation | Find a better compound | Run simulations, generate analogs, register and promote compounds | See patient-level clinical data |
| Clinical Research Coordinator | Clinical Development | Run the study well at their site | Consent and randomize patients, complete visits or record them as missed, record data and adverse events, answer queries | Verify data. Close queries. See unblinded arms |
| Clinical Research Associate | Clinical Development | Make sure site data match their sources | Verify data records and adverse events against source documents, raise queries | Enter or change site data. Answer queries. See unblinded arms |
| Clinical Data Manager | Clinical Development | Get clean data to study lock | Raise, close and re-query queries, report adverse events to safety and reconcile them with their safety cases, lock studies, report enrollment, and send, approve and amend protocol versions | See unblinded arms. Change safety assessments |
| Drug Safety Physician | Safety and Regulatory | Protect patients and meet reporting deadlines | Triage, assess, flag and merge cases, run detection and evaluate, confirm and refute signals, request unblinding, prepare submissions and approve those they did not prepare | Change clinical data. Release batches |
| Portfolio Strategist | Clinical Development and Scientific Innovation | Fund the assets and indications most likely to reach patients | Explore opportunities and development options, from discovery's compounds | See patient-level clinical data |
| Program Leader | Clinical Development | Take one asset to submission | Shape the target product profile, development options and study concepts of a program or opportunity | See unblinded arms |
| Clinical Scientist | Clinical Development | A design that answers the right question for the program | Explore study concepts and study scenarios, shape objectives, criteria and assessments, amend protocol versions, and sign their approval second | See unblinded arms |
| Biostatistician | Clinical Development | A design that answers its question reliably and efficiently | Define estimands and the assumptions of trial simulations | See unblinded arms |
| Medical Writer | Clinical Development | One coherent, approvable protocol | Confirm contributions, write the narrative, send protocol versions for review | See unblinded arms |
| Clinical Operations Lead | Clinical Development and Partners (the platform's own domain) | A plan that delivers on time and on budget, with service providers overseen | Build study budgets and site selections, run and compare trial simulations; approve, suspend, resume and retire outside agents; make, widen and end assignments of organizations and people to studies and sites | See unblinded arms. Approve an agent they registered |
| CRO Data Manager | Clinical Development and Partners | Clean data at the contract research organization's sites, and an agent it can answer for | Answer and close data queries at its organization's sites; register its organization's agents and decide their proposals | See unblinded arms. See anything outside its organization's sites. Approve its own agents |
| Quality Lead | Scientific Innovation and Safety and Regulatory | Keep every batch compliant | Release and quarantine batches, open, investigate and close quality events, assign CAPAs and record their outcomes | Assess safety cases, or see a patient's assigned arm |
| Structure Steward | Structure (the platform's own domain) | A structure that keeps up with the work and stays healthy | Draft, propose, withdraw, apply and roll back change sets; approve those for parts nobody else owns, when someone else drafted them | See any type that holds personal health data. Approve a change set alone that they drafted |
| Access Steward | Access (the platform's own domain) | The right people holding the right roles, for as long as their work needs them | Grant, change and end holdings; review suggestions from the variants people hold, and dismiss them or send one to the Structure Steward as a new default; match a newcomer's permissions to roles; import a CRO's export of its people's grants, and map its grants; end or keep the holdings of people a later export no longer lists; approve or decline grants and changes that widen someone's access to personal health data, when another Access Steward made them | See any of the domain's records. Grant, approve or end a holding of their own. Approve a grant they made |

Each role's navigation lists the entry types of its work domains (platform spec section 5.1). A role also works across some contained types, which stay in its navigation: the clinical roles across patients, visits, data records, data queries and adverse events; the external agent across data queries; the Quality Lead across quality events and CAPAs; the Drug Safety Physician across quality events; the Computational Chemist across assay results. The Clinical Scientist and Program Leader work across study concepts. Since Design and Plan is part of Clinical Development, everyone in Clinical Development sees its entry types, opportunities and programs, beside studies and sites, and the Portfolio Strategist sees studies and sites beside opportunities and programs. What each may do is still set by its permissions.

The six Design and Plan personas run Run trial simulation (Clinical Scientist, Biostatistician and Clinical Operations Lead) and the protocol methods named for them until the methods of section 3.8 are built; they read and navigate the design and plan graph now.

**Access** (platform spec 3.3, Roles and permissions). What each persona reaches, and which properties are sensitive:

- **Every type that holds no personal health data**, for every persona who is a person. The external agent reaches only what it lists, below.
- **Personal health data, the minimum necessary.** A grant of personal health data follows HIPAA's minimum necessary standard (45 CFR 164.502(b)): a persona reaches a type that holds it only when its methods, metrics or journeys need that type, and the platform never gives one through a shorthand (platform spec 3.3). Patients are known only by study codes, but their records are still health information, and the standard still applies.

  | Persona | Personal health data it reaches | Because |
  |---|---|---|
  | Clinical Data Manager | Patients, visits, data records, data queries, adverse events, safety cases, data points | Verifies and queries the data, reports events to safety and reconciles them with their cases (J1), and acts on missing and disallowed observations |
  | Clinical Research Coordinator | Patients, visits, data records, data queries, adverse events | Enrolls patients, records visits, data and events, and answers queries at their sites |
  | Clinical Research Associate | Patients, visits, data records, data queries, adverse events | Verifies records and events against source at the sites they monitor |
  | CRO Data Manager | Patients, visits, data records, data queries | Answers data queries at their organization's sites, as the agents they answer for do |
  | Drug Safety Physician | Patients, visits, data records, adverse events, safety cases, medical inquiries | Triages and assesses cases against the patient's events and data, unblinds under rule 2 (J1), and answers medical inquiries and flags duplicates among them |
  | Quality Lead | Patients, safety cases | Finds every patient who received a deviating batch and every case that may involve it (J3) |
  | Every other persona, and the Structure and Access Stewards | None | Their work is research, design, planning, operations, portfolio, the structure or who holds which role, which needs no patient's record. Both Stewards also say they read no personal data, so a grant of any is refused |

  A persona's metrics, lists, search, chat and To do therefore never show what it does not reach, not even as a count.
- **Sensitive properties**, hidden from every role not granted them:
  - A patient's **assigned arm**, which blinding protects (rule 2). Only the Drug Safety Physician is granted it, as the one persona who may unblind a patient and who needs the arm to assess a serious, unexpected event; while a study is blinded, rule 2 still hides it until that patient is unblinded. A grant of personal health data follows HIPAA's minimum necessary standard (45 CFR 164.502(b)): a persona is granted it only when its work needs it. The Quality Lead's work is batches, quality events and CAPAs, which never need a patient's treatment, so it is not granted the arm.
  - A safety case's **note from the reporter**: free text from outside the safety team that may name or describe a person. The Clinical Data Manager, who writes it in Report to safety, and the Drug Safety Physician, who assesses the case, are granted it. The Quality Lead reaches safety cases but is not granted it: J3 needs which cases, not what the reporter said.
  - A medical inquiry's **question** is not sensitive, though it is free text too: it titles the inquiry, and a title uses only what no role hides (platform spec 3.1, Title). It is protected by access instead: a medical inquiry holds personal data, and only the Drug Safety Physician reaches it.

**Outside agents** (platform spec 3.4, Outside agents). The External CRO agent is the role of a contract research organization's agent. It answers data queries and closes them at its organization's sites (see the External agent journey in section 10).

- **What it reads, and nothing else:** data queries, the data records they are raised on, their visits, patients by their study codes, sites and studies. Never a patient's assigned arm.
- **Autonomy, by reversibility:** Answer query acts, because a wrong answer can be challenged with Re-query. Close query proposes, because a closed query is final: the agent's accountable person confirms or rejects it.
- **Oversight.** The sponsor's Clinical Operations Lead oversees outside agents, as ICH E6(R3) asks a sponsor to oversee its service providers: approving, suspending, resuming and retiring them. A CRO Data Manager registers their organization's agents and answers for them.

**Scope** (platform spec 3.3). Four roles are scoped. The CRO Data Manager and the External CRO agent act within their organization's assignment to a study and its sites. The Clinical Research Coordinator acts at the sites they are assigned to, and the Clinical Research Associate at the sites they monitor. Patients, visits, data records, data queries and adverse events belong to the site the patient is at; a site belongs to itself, and a study to itself. Other types are not limited by scope.

**Assignments** are made by the Clinical Operations Lead, from the signed contract for an organization (by reference and date) and from staffing for the sponsor's monitors and the sites' coordinators. An assignment starts with whom it assigns and when; Cover a study and Cover a site widen it, one root at a time; End assignment sets its last day, with why. Narrowing an assignment is ending it and making a new one, so every change of access is a recorded decision. Sites will assign their own coordinators, from their delegation logs, once sites are modeled as organizations with their own people (section 12).

The Structure Steward is the platform's own canonical role (platform spec section 3.7), not one of this domain's: every domain has one. This domain gives it its metrics, below, and a person in the seed. **Who owns what** follows the platform's rule: the roles that create and edit a type own it and its parts, as the Creating and editing table below says, so a change to study scenarios is approved by a Clinical Scientist or a Clinical Operations Lead; a skill's owner is named in section 3.9; the types nobody creates or edits, from adverse events to forecasts, are owned by the Structure Steward until the domain names their owners (section 12).

The Access Steward is the platform's own role for access (platform spec section 3.3, Who changes access), not one of this domain's. It grants each person's holdings, dated and with why, and ends them. In this domain a grant waits for a second Access Steward when it reaches a type in the personal health data table above, or the assigned arm or the reporter's note, that none of the person's holdings in force already does; so does a change to a holding that adds one. Assignments stay with the Clinical Operations Lead (Assignments, above), since they follow contracts and staffing. This domain gives the Access Steward its metrics, below, and two people in the seed, so a grant can always be approved by someone other than the one who made it.

**Learning from variants** (platform spec section 3.3) uses this domain's numbers, declared with the roles: a variant is common when at least 3 people hold it and at least half of the role's holders do; growing when more people hold it today than 90 days ago; and every variant held by one person is suggested for review, since a single person's exception is where access most often outlives the work. A role match (platform spec section 3.3, Both directions) is close enough when its difference is 6 or less, counting each permission on personal health data twice: a monitor who also re-queries is two away from the Clinical Research Associate, one permission on personal health data, while most roles are dozens apart. An import asks for confirmation before it treats more than half of the people its system's last import listed as gone, since a CRO's export cut short is likelier than half its monitors leaving at once. A change to a role's defaults, from an accepted suggestion, is approved by the Structure Steward, who owns roles until the domain names an owner for them (section 12).

The same object must look different to each persona. A Batch is a production record to the Quality Lead, a supply item to the Clinical Data Manager and a possible cause to the Drug Safety Physician. The platform must explain why each persona sees what it sees.

---

### Creating and editing

Platform spec 5.3. Each persona may create and edit the types of its own work; organizations may vary this like any permission.

| Persona | Creates and edits |
|---|---|
| Computational Chemist | Compounds, experiments, assay results, formulations |
| Quality Lead | Processes, batches |
| Clinical Data Manager | Studies, sites, protocols, visits |
| Clinical Research Coordinator | Patients, visits |
| Drug Safety Physician | Medical inquiries, products |
| Portfolio Strategist | Programs, opportunities, development options, target product profiles, outcome targets |
| Program Leader | Programs, opportunities, development options, target product profiles, study concepts, outcome targets |
| Clinical Scientist | Study concepts, study scenarios, protocols and their design objects (populations, objectives, estimands, endpoints, eligibility criteria, arms, interventions, planned visits, assessments), outcome targets |
| Biostatistician | Objectives, estimands, endpoints |
| Medical Writer | Protocols, contributions, and the design objects of protocols except estimands |
| Clinical Operations Lead | Study scenarios, study budgets, site selections, proposed sites, sites, organizations, assignments |
| CRO Data Manager | Agents of their organization, by registering them |

The Clinical Research Associate and the external agent create and edit nothing, and outside agents are edited only by their lifecycle's methods; their work is verifying and answering. These types come only through methods and models, so nobody creates or edits them directly: adverse events, data records, data queries, safety cases, signals, submissions, quality events, CAPAs, simulations, trial simulations, forecasts, design signals and decisions. Classifying states, chosen at creation and corrected by editing: an arm's role, an assessment's purpose and burden, an eligibility criterion's kind and testability, an endpoint's type, an objective's level, an opportunity's kind, an outcome target's measure, a study's phase and blinding, a site's payment, a batch's deviation risk and a proposed site's status. Every other state starts at its first value and changes only through methods.

### Home metrics

The metrics each persona watches on Home (platform spec 5.1, Home), declared in `roles.ttl`. Thresholds are counts: health is Watch at the first and At risk at the second. Metrics without thresholds are information only.

| Persona | Metric | Counts | Watch, at risk |
|---|---|---|---|
| Clinical Data Manager | Open data queries | Data queries open | 3, 6 |
| | Data records awaiting verification | Data records entered | 10, 20 |
| | Adverse events awaiting reconciliation | Adverse events reported to safety | 1, 3 |
| | Overdue visits | Visits scheduled, past their date | 1, 3 |
| | Missing observations | Data points missing, open | 1, 5 |
| | Observations not allowed | Data points not allowed, open | 1, 3 |
| Clinical Research Coordinator | Overdue visits; Adverse events awaiting verification; Open data queries | As named | 1, 3 |
| Clinical Research Associate | Data records awaiting verification; Adverse events awaiting verification; Open data queries | As named | as above |
| Drug Safety Physician | Serious cases awaiting assessment | Safety cases serious, received or triaged | 1, 3 |
| | Submissions due soon or overdue | Submissions in draft or in review, past their due date or within the due-soon days of rule 1 | 1, 2 |
| | Signals awaiting evaluation | Signals detected or under evaluation | 1, 3 |
| Quality Lead | Open quality events | Quality events open, investigating or with a CAPA assigned | 1, 3 |
| | Batches at high deviation risk; Quarantined batches | As named | 1, 2 |
| Computational Chemist | Candidates | Compounds at candidate | Information |
| | Simulations awaiting review; Unsigned experiments | As named | 2, 5 |
| Portfolio Strategist | Opportunities being explored | Opportunities exploring | Information |
| | Opportunities awaiting a decision | Opportunities recommended | 1, 3 |
| | Forecasts missing their target | Forecasts current and missed | 1, 3 |
| Program Leader | Study concepts in draft | Study concepts draft | Information |
| | Opportunities awaiting a decision; Forecasts missing their target | As above | 1, 3 |
| Clinical Scientist | Forecasts missing their target; Design signals raised; Criteria that cannot be tested yet | As named | 1, 3 |
| | Study concepts in draft | As above | Information |
| Biostatistician | Incomplete estimands; Forecasts missing their target | As named | 1, 3 |
| Medical Writer | Contributions to confirm | Contributions proposed | 1, 3 |
| | Protocols in draft | Protocols draft | Information |
| Clinical Operations Lead | Budgets over their ceiling | Study budgets over ceiling | 1, 2 |
| | Forecasts missing their target; Design signals raised | As above | 1, 3 |
| | Sites still proposed | Proposed sites proposed | Information |
| | Agents awaiting approval | Agents registered | 1, 3 |
| | Agents paused | Agents paused by their ceilings | 1, 2 |
| External CRO agent | Open data queries | As above, within its scope | 3, 6 |
| CRO Data Manager | Agent proposals to decide | Agent proposals pending, for agents they answer for | 1, 5 |
| | Open data queries | As above, within its scope | 3, 6 |
| Structure Steward | Change sets awaiting approval | Change sets proposed | 1, 3 |
| | Deprecated values | Values deprecated | 1, 3 |
| | Change sets applied | Change sets applied | Information |
| Access Steward | Grants awaiting approval | Holdings proposed | 1, 3 |
| | Suggestions to review | Suggestions from variants, open | 1, 5 |

### To do

These make To do work for this domain (platform spec section 5.1).

- **On-demand methods**, which a person chooses to run rather than work waiting: Run trial simulation, Compare study scenarios, Amend protocol, Run simulation, Generate analogs, Invalidate result, Quarantine batch, Open quality event, Record data, Record adverse event, Raise query, Cover a study, Cover a site, Unblind patient, Flag duplicate, Report enrollment, Generate narrative, Run signal detection.
- **Main actions**, each carrying its object's work on: Register, Promote to candidate, Sign experiment, Release batch, Consent, Randomize, Complete visit, Verify data record, Verify adverse event, Reconcile adverse event, Report to safety, Send protocol for review, Approve protocol, Answer query, Close query, Lock study, Triage, Assess, Merge duplicate, Prepare expedited report, Close case, Send for review, Submit, Evaluate signal, Start investigation, Assign CAPA, Close quality event, Start CAPA, Record CAPA outcome.
- **Tasks that are not main actions**, since they are the exception or a judgment the platform must not lean on: Record missed visit, Re-query, Confirm signal, Refute signal.
- **Urgent values:** high deviation risk (high), elevated deviation risk (medium), a serious adverse event or case (high), a critical quality event (high), a major quality event (medium). A submission due soon or overdue needs no urgency of its own: its deadline puts it first.
- **Deadlines:** a submission's due date, while it is in draft or in review, and the date a visit is scheduled for, while it is scheduled.

### Briefings

The first specific briefings (platform spec 3.3, Briefings), both for Study and both adapting Holds work. They are the platform's first test that one object is worth two overviews: the Clinical Data Manager reaches the study's patients and their data; the Clinical Operations Lead reaches none of it, so not one of those figures, even as a count. Every other type is briefed by its reference briefing. Both are version 1.0, owned by the Clinical Data Manager, the role that may create and edit studies (platform spec 3.7, Owners approve).

**Reported enrollment.** A Clinical Operations Lead answers for a study delivered on time and reaches no patients, so the platform never counts them for that role, not even as a total. A total for the whole study names nobody, and sponsors share it with everyone who delivers the study. So it is recorded, not counted: the Clinical Data Manager, who reaches the patients, reports it with **Report enrollment**, giving how many are randomized and as of when. It is a deliberate step by a person, with their name on it, and it gives no figure for a site or an arm, which in a small study could point to a person or weaken the blind. The Clinical Data Manager's own overview counts the patients themselves, so an out-of-date report is seen by the person who can put it right.

The last column is what each shows for the Phase II study, ST-01, in the seed graph, read as each persona with no organization or site scope. It is these briefings' answer key: a test holds them to it. Figures that depend on today's date are described, not given.

**Study, for the Clinical Data Manager.** Guidance: this person's goal is clean data at study lock. Lead with what stops a lock, and where it is, since the remedy is a conversation with a site.

| Tier | Question | Reading | ST-01 in the seed |
|---|---|---|---|
| Vital signs | Open data queries | Metric within; watch 3, at risk 6 | 3, Watch |
| | Data records awaiting verification | Metric within; watch 10, at risk 20 | 14, Watch |
| | Adverse events awaiting reconciliation | Metric within; watch 1, at risk 3 | 2, Watch |
| | Overdue visits | Metric within; watch 1, at risk 3 | By today's date |
| Shape | How far is enrollment? | Share: patients randomized or completed, of the planned enrollment of the protocol in force | 10 of 240 |
| | Where is the unverified data? | Spread: data records entered, by site | SITE-1 6, SITE-2 5, SITE-3 3 |
| | How are the queries moving? | Spread: data queries, by status | Open 3, answered 3, closed 2 |
| Specifics | Which queries are open? | List: data queries open | The 3 open |

**Study, for the Clinical Operations Lead.** Guidance: this person's goal is a study delivered on time and on budget, with its service providers overseen. Lead with whether the sites can work, then who covers them, then what is about to change in the plan.

| Tier | Question | Reading | ST-01 in the seed |
|---|---|---|---|
| Vital signs | Sites activated | Share: sites activated, of the study's sites | 3 of 3 |
| | Sites with payment overdue | Count: sites, payment overdue; watch 1, at risk 2 | 1, Watch |
| | Assignments | Count: assignments that cover the study | 3 |
| Shape | How far is enrollment? | Share: the study's reported enrollment, of the planned enrollment of the protocol in force | 10 of 240, with the date reported |
| | How are the sites paid? | Spread: sites, by payment | Current 2, overdue 1 |
| Specifics | Which sites are owed? | List: sites, payment overdue | SITE-3 |
| | What is about to change? | List: study scenarios that explore the study | SSC-4, the Week 16 safety visit, draft |

Your move and the verdict are the platform's to work out, so neither briefing declares them. With no model, the Clinical Operations Lead's verdict is "Watch: 1 site with payment overdue."

Every other type takes a reference briefing, with nothing declared. Three examples, read the same way, hold the platform to them:

| Object | Read by | Reference briefing | What it shows |
|---|---|---|---|
| The submission SUB-1, due 2026-11-17 | Drug Safety Physician | Moves along | At risk, by how many days it is overdue, and waiting for them; behind it, the safety case SC-003 |
| The data query Q-01 | Clinical Data Manager | Moves along | Waiting for the CRO Data Manager, to answer it; behind it, the data record DR-005 |
| The product P-101 | Drug Safety Physician | Is relied on | 7 objects rely on it, 6 safety cases and 1 signal, and 6 of them wait for them |

The seed graph records no history, so no object says how long it has been at its stage until a person moves it.

### Interaction archetypes

Each method's interaction archetype, derived by the rules in platform spec section 5.4. No method overrides its rule. Run simulation and Run signal detection are marked as running in the background.

| Method | On | Archetype |
|---|---|---|
| Sign experiment | Experiment | Review and sign |
| Submit | Submission | Review and sign |
| Approve protocol | Protocol | Review and sign |
| Run signal detection | Product | Start and track |
| Run simulation | Compound | Start and track |
| Run trial simulation | Study Scenario | Start and track |
| Compare study scenarios | Study Scenario | Compare and decide |
| Flag duplicate | Safety Case | Compare and decide |
| Merge duplicate | Safety Case | Compare and decide |
| Generate analogs | Compound | Review a draft |
| Generate narrative | Safety Case | Review a draft |
| Answer query | Data Query | Fill in |
| Re-query | Data Query | Fill in |
| Record adverse event | Patient | Fill in |
| Record data | Visit | Fill in |
| Record missed visit | Visit | Fill in |
| Assess | Safety Case | Fill in |
| Assign CAPA | Quality Event | Fill in |
| Confirm signal | Signal | Fill in |
| Consent | Patient | Fill in |
| Invalidate result | Assay Result | Fill in |
| Open quality event | Batch | Fill in |
| Promote to candidate | Compound | Fill in |
| Quarantine batch | Batch | Fill in |
| Raise query | Data Record | Fill in |
| Record CAPA outcome | CAPA | Fill in |
| Refute signal | Signal | Fill in |
| Release batch | Batch | Fill in |
| Report to safety | Adverse Event | Fill in |
| Send for review | Submission | Fill in |
| Start investigation | Quality Event | Fill in |
| Triage | Safety Case | Fill in |
| Unblind patient | Patient | Fill in |
| Close case | Safety Case | Confirm |
| Close quality event | Quality Event | Confirm |
| Close query | Data Query | Confirm |
| Cover a study | Assignment | Choose an object |
| Cover a site | Assignment | Choose an object |
| Complete visit | Visit | Confirm |
| Reconcile adverse event | Adverse Event | Confirm |
| Verify adverse event | Adverse Event | Confirm |
| Verify data record | Data Record | Confirm |
| Evaluate signal | Signal | Confirm |
| Send protocol for review | Protocol | Confirm |
| Amend protocol | Protocol | Fill in |
| Lock study | Study | Confirm |
| Prepare expedited report | Safety Case | Confirm |
| Randomize | Patient | Confirm |
| Register | Compound | Confirm |
| Start CAPA | CAPA | Confirm |

Cover a study and Cover a site are Choose an object; no method in this domain needs Step by step yet. Compare study scenarios is a set method (platform spec 5.4, Acting on a set): it is offered when two to four scenarios with the same parent are chosen together, and never on one scenario alone.

**Run for many objects.** Free text and links describe one object, so every such input is marked as about each object (platform spec 5.4) and a batch of its method runs one after another: a note to safety, a reason, a justification, a question, an answer or a summary is given for each object in turn. The exceptions are a simulation's model type and analogs' target property, settings that hold for every compound. Choices, such as seriousness or causality, and people are shared, so Triage or Assess runs together. Reporting two adverse events to safety therefore goes through each event in turn for its note.

The three signed methods carry these meanings (platform spec section 3.4, Electronic signatures), and are signed under the platform's reference practice for signing, the notary (platform spec section 3.3, The notary practice), which the world names. It runs its latest approved version; nothing is pinned yet. Approve protocol uses a variant of it, Protocol approval, with a second signer:

| Method | Meaning of the signature |
|---|---|
| Sign experiment | Authorship: I performed this experiment, and its record is complete and accurate. |
| Approve protocol, the Clinical Data Manager who runs it | Approval: I approve this protocol version for use in the study. |
| Approve protocol, a Clinical Scientist, second | Approval: I approve the scientific design of this protocol version. |
| Submit | Approval: I approve this report for submission to the regulatory authority. |

A protocol version stays in review until both have signed. Changing it, or anything specified in it, voids the signatures given (platform spec section 3.3, The notary practice). The Clinical Data Manager may withdraw the request, and the Clinical Scientist may decline it with a reason.

---

### Problem classes

Each method's steps, by Recognizing a class in platform spec section 5.4, as its answer key: what a world pinned to the rules does, and what a model's choices are measured against. The ontology carries the marks named here, and the gateway gives each method these steps; the patterns are still drawn by the archetypes above.

| On | Method | Steps | Marks it needs |
|---|---|---|---|
| Compound | Run simulation | Missing facts → Go-ahead → Follows from the data |  |
| Compound | Generate analogs | Follows from the data → Missing facts → Judge a proposal → Go-ahead |  |
| Compound | Register | Go-ahead |  |
| Compound | Promote to candidate | Follows from the data → Explain why → Go-ahead | `p:isReason` on Rationale |
| Experiment | Sign experiment | Pick from what exists → Vouching |  |
| Patient | Consent | Missing facts → Go-ahead |  |
| Patient | Randomize | Follows from the data → Point of no return | `p:irreversible` |
| Patient | Record adverse event | Missing facts → Go-ahead | `p:personsJudgment` on Seriousness |
| Patient | Unblind patient | Follows from the data → Explain why → Point of no return | `p:isReason` on Justification; `p:irreversible` |
| Assay Result | Invalidate result | Explain why → Go-ahead | `p:isReason` on Reason |
| Visit | Complete visit | Go-ahead |  |
| Visit | Record data | Missing facts → Go-ahead |  |
| Visit | Record missed visit | Explain why → Go-ahead | `p:isReason` on Reason |
| Data Record | Raise query | Missing facts → Go-ahead |  |
| Data Record | Verify data record | Follows from the data → Vouching | `p:attests` |
| Data Query | Answer query | Missing facts → Go-ahead |  |
| Data Query | Close query | Go-ahead |  |
| Data Query | Re-query | Explain why → Go-ahead | `p:isReason` on Why the answer does not resolve it |
| Adverse Event | Verify adverse event | Vouching | `p:attests` |
| Adverse Event | Reconcile adverse event | Follows from the data → Vouching | `p:attests` |
| Adverse Event | Report to safety | Missing facts → Handing over | `p:handsOver` |
| Study | Report enrollment | Missing facts → Go-ahead |  |
| Study | Lock study | Follows from the data → Point of no return | `p:irreversible` |
| Protocol | Send protocol for review | Follows from the data → Handing over | `p:handsOver` |
| Protocol | Approve protocol | Vouching |  |
| Protocol | Amend protocol | Follows from the data → Missing facts → Go-ahead |  |
| Study Scenario | Run trial simulation | Follows from the data → Judge a proposal → Missing facts → Go-ahead → Follows from the data |  |
| Study Scenario | Compare study scenarios | Weigh alternatives → Explain why → Go-ahead | `p:isReason` on Rationale |
| Safety Case | Triage | Missing facts → Go-ahead | `p:personsJudgment` on Seriousness and Expectedness |
| Safety Case | Assess | Missing facts → Go-ahead | `p:personsJudgment` on Causality |
| Safety Case | Generate narrative | Judge a proposal → Go-ahead |  |
| Safety Case | Flag duplicate | Weigh alternatives → Judge a proposal → Go-ahead |  |
| Safety Case | Merge duplicate | Follows from the data → Weigh alternatives → Go-ahead |  |
| Safety Case | Prepare expedited report | Follows from the data → Go-ahead |  |
| Safety Case | Close case | Follows from the data → Go-ahead |  |
| Submission | Send for review | Handing over | `p:handsOver` |
| Submission | Submit | Pick from what exists → Point of no return | `p:irreversible` |
| Product | Run signal detection | Follows from the data → Go-ahead → Follows from the data |  |
| Signal | Evaluate signal | Go-ahead |  |
| Signal | Confirm signal | Explain why → Go-ahead | `p:isReason` on Rationale |
| Signal | Refute signal | Explain why → Go-ahead | `p:isReason` on Rationale |
| Batch | Release batch | Follows from the data → Pick from what exists → Vouching | `p:attests` |
| Batch | Quarantine batch | Explain why → Go-ahead | `p:isReason` on Reason |
| Batch | Open quality event | Missing facts → Go-ahead | `p:personsJudgment` on Severity |
| Quality Event | Start investigation | Handing over | `p:handsOver` |
| Quality Event | Assign CAPA | Missing facts → Handing over | `p:handsOver` |
| Quality Event | Close quality event | Follows from the data → Go-ahead |  |
| CAPA | Start CAPA | Go-ahead |  |
| CAPA | Record CAPA outcome | Missing facts → Go-ahead | `p:personsJudgment` on Outcome |
| Assignment | Cover a site | Pick from what exists → Go-ahead |  |
| Assignment | Cover a study | Pick from what exists → Go-ahead |  |

- **Where a model would move a class.** Record adverse event's account of what happened is Hard to put in fields, a model drawing it out of the person and proposing the terms and dates from it, while its seriousness stays the person's. Run trial simulation's outcome measures, which its skill does not propose, a model may propose from the study's history. Reconcile adverse event, where an agent may run it and the event and its case agree, follows from the data, and comes back to the person as Weigh alternatives where they disagree. Cover a site or a study with only one candidate follows from the data. None of these moves applies where the world is pinned.
- **Left as they are, on purpose.** Merge duplicate is not marked irreversible: whether a merge can be undone is an open question (section 12). Approve protocol and Sign experiment vouch by their signatures, so they need no `p:attests`.

## 7. Business Context

Rules the Guard agent enforces. They are data in the business context, not code.

1. **Expedited reporting.** A serious, unexpected case with possible or probable causality must be submitted within 15 days of receipt. Within 3 days of the deadline, its Submission is due soon.
2. **Blinding.** While a study is blinded, no persona sees a patient's arm. A Drug Safety Physician may unblind one patient only when that patient's Safety Case is triaged as serious and unexpected, so the arm is needed to assess causality for a possible expedited report. Every unblinding is logged with its justification.
3. **Batch release.** A batch with an open Quality Event cannot be released.
4. **Data integrity.** Signed, verified, approved and closed records cannot be edited: signed experiments, verified data records and adverse events, approved or superseded protocol versions, locked studies and closed safety cases. They can only be corrected by a new linked record.
5. **Separation of duties.** The person who prepares a Submission cannot approve it.
6. **Human review.** Generated narratives and generated analogs are drafts until a human accepts them.
7. **Signal detection.** For a product and a reaction, count the cases: those of the product with the reaction (a), the product's other cases (b), other products' cases with the reaction (c), and other products' other cases (d). A case flagged as a duplicate of another is not counted. The pair is a signal when all three hold (the criteria of Evans, Waller and Davis, 2001):
   - at least 3 cases, a ≥ 3;
   - a proportional reporting ratio of at least 2, where PRR = (a / (a + b)) / (c / (c + d)); when no other product's case has the reaction, the ratio is unbounded and meets this;
   - a chi-squared statistic with Yates' correction of at least 4, where χ² = N (|ad − bc| − N/2)² / ((a + b)(c + d)(a + c)(b + d)) and N = a + b + c + d.

   The three thresholds are parameters of the rule. With no other product's cases to compare with, the analysis cannot run, and the run fails with that reason.

---

## 8. Regulatory Obligations

The platform is a regulated system in these domains. These obligations apply on top of platform spec section 7.

| Obligation | What the platform must do |
|---|---|
| Electronic records and signatures (21 CFR Part 11, EU GMP Annex 11) | Audit trails on every regulated record. Signatures bound to their record with the signer, time and meaning. Controlled access |
| Data integrity (ALCOA+) | Records are attributable, legible, contemporaneous, original, accurate, complete, consistent, enduring and available |
| Computerized system validation (GxP) | The configuration (ontology, methods, policies, catalog) is validated for its intended use, and changes to it go through change control |
| Good clinical practice (ICH E6) | Blinding and trial integrity are protected. Every clinical data point traces to its source |
| Oversight of service providers (ICH E6(R3)) | The sponsor approves each outside agent before it acts, can suspend it at any time, and sees everything it did, read and proposed, under whose accountability |
| Safety reporting (ICH E2B(R3)) | Expedited reports are produced as E2B(R3) individual case safety reports |
| Patient privacy (HIPAA, GDPR) | Patients are pseudonymized outside the clinical domain. Direct identifiers are visible only to roles that need them |

---

## 9. Ontology

The domain is written in the platform's ontology format (platform spec section 3.1), in `ontology/life-sciences/`.

| File | Holds |
|---|---|
| `model.ttl` | Object types, state dimensions, relationships and their shapes |
| `terms.ttl` | The value of every state dimension, as SKOS concepts with NCIt mappings |
| `methods.ttl` | Methods, their inputs, preconditions and effects |
| `rules.ttl` | The business rules in section 7, with their parameters |
| `roles.ttl` | The personas in section 6: what they reach, the methods they may run and the sensitive properties they see |

- **Namespace.** `https://w3id.org/pablo-platform/life-sciences#`, with concepts under `…/life-sciences/term#` and shapes under `…/life-sciences/shape#` (platform spec section 3.1). Example and seed data use `https://example.org/`, which is reserved for examples, so it can never be mistaken for real records.
- **Titles.** Each type titles its objects from a template (platform spec section 3.1, Title). The first alternative whose values are all present is used:

  | Type | Title | Example |
  |---|---|---|
  | Compound | Its name, or "Analog of" its parent | CMP-4471, JAK1 inhibitor |
  | Simulation | Model type, prediction for the compound | ADMET prediction for CMP-4471, JAK1 inhibitor |
  | Experiment | Aim, compound | Kinase selectivity panel, CMP-4471, JAK1 inhibitor |
  | Assay Result | The result | JAK1 IC50 4.2 nM |
  | Formulation | Its name | Velcorin 25 mg film-coated tablet |
  | Process | Manufacturing process for the formulation | Manufacturing process for Velcorin 25 mg film-coated tablet |
  | Batch | Lot number | Lot VL25-2410-02 |
  | Study | Short name and title | VELOCITY-2: Velcorin in moderate to severe rheumatoid arthritis |
  | Protocol | Name and version, or "Amendment to" the version it amends | VELOCITY-2 protocol, version 2.0 |
  | Site | Its name | Northfield General Hospital |
  | Patient | Patient at the site, never a name | Patient at St. Brendan's University Hospital |
  | Visit | Visit name for the patient's identifier | Week 12 visit for PT-03 |
  | Data Record | The value | Heart rate 72 bpm |
  | Data Query | The question | Units missing for this value; please confirm against the source |
  | Adverse Event | The verbatim term | Fever and cough; admitted to hospital with pneumonia |
  | Safety Case | Reactions with the product, or "Case from" its source | Skin rash, nausea with Velcorin 25 mg tablets |
  | Product | Its name | Velcorin 25 mg tablets |
  | Signal | Reaction with the product | Drug-induced liver injury with Velcorin 25 mg tablets |
  | Submission | Expedited report for the case | Expedited report for SC-003 |
  | Quality Event | Its description | Tablet hardness below specification in lot VL25-2410-02 |
  | CAPA | Its action | (none in the seed) |
  | Medical Inquiry | The question | Rash and nausea in the first week of Velcorin: report or wait? |
  | Program | Its name | Velcorin in immune-mediated inflammatory disease |
  | Target Product Profile | "Target product profile:" and its indication | Target product profile: moderate to severe rheumatoid arthritis |
  | Opportunity, Development Option | Its name | A follow-on JAK1 inhibitor with lower liver risk |
  | Study Concept | Its name | VELOCITY-3: Phase III of Velcorin in moderate to severe rheumatoid arthritis |
  | Study Scenario | Its name | VELOCITY-3 baseline: 640 patients, 9 countries |
  | Population | Its description | Adults with moderate to severe rheumatoid arthritis and an inadequate response to methotrexate |
  | Objective, Endpoint, Eligibility Criterion | Its statement | ACR20 response at Week 24 |
  | Estimand | "Estimand:" and its variable | Estimand: ACR20 response at Week 24 |
  | Arm, Intervention, Planned Visit, Assessment | Its name | Week 12 |
  | Study Budget, Site Selection | Its name | VELOCITY-3 baseline budget |
  | Proposed Site | The site it proposes, or "Proposed site in" its country | Northfield General Hospital |
  | Trial Simulation | "Simulation of" its scenario | Simulation of VELOCITY-3 baseline: 640 patients, 9 countries |
  | Forecast | Measure, median and unit | Last patient in: 23 months |
  | Outcome Target | Measure, comparison, threshold and unit | Last patient in at most 20 months |
  | Contribution | Its name | Safety monitoring section, imported from Word |
  | Design Signal | What history shows | Hand MRI at three visits served no endpoint, and studies like it took about 2 months longer to activate sites |
  | Decision | Its rationale | Parked until VELOCITY-3 is designed, so the program does not run two Phase III studies at once |

  Methods that create objects record what the person typed where a title needs it: the model type, the query's question, the quality event's description and the CAPA's action.
- **Relationships.** Each relationship reads both ways, as verb phrases that complete "this object ... these objects", says which end is part of the other, and, where the domain is certain, says that an object links to at most one object along it (platform spec section 3.1). From these, every object's panel takes its tabs: a study's Sites and Patients, a patient's Visits and Adverse Events, a data record's Data Queries (platform spec section 5.1, Within an object).

  | Relationship | From → To | Reads back as | Containment | At most |
  |---|---|---|---|---|
  | predicts | Simulation → Compound | is predicted by | Related only | one compound |
  | tests | Experiment → Compound; Study → Formulation | is tested in | Related only | Many |
  | produces | Experiment → Assay Result | is produced by | The assay result is part of the experiment | Many |
  | contains | Formulation → Compound | is contained in | Related only | Many |
  | manufactures | Process → Formulation | is manufactured by | Related only | one formulation |
  | follows | Batch → Process | is followed by | Related only | one process |
  | derived from | Compound → Compound | is the source of | Related only | one parent |
  | runs at | Study → Site | hosts | Related only | Many |
  | conducted under | Study → Protocol | governs | Related only | one protocol |
  | amends | Protocol → Protocol | is amended by | Related only | one version |
  | enrolled in | Patient → Study | enrolls | The patient is part of the study | one study |
  | enrolled at | Patient → Site | enrolls | Related only | one site |
  | receives | Patient → Batch | is received by | Related only | Many |
  | for | Visit → Patient | has | The visit is part of the patient's record | one patient |
  | captured at | Data Record → Visit | captures | The data record is part of the visit | one visit |
  | raised on | Data Query → Data Record; Quality Event → Batch | has | The query is part of the data record; the quality event is part of the batch's record | one data record; one batch |
  | experienced by | Adverse Event → Patient | experienced | The adverse event is part of the patient's record | one patient |
  | originates from | Safety Case → Adverse Event or Medical Inquiry | is the source of | Related only | one source |
  | concerns | Safety Case → Product; Signal → Product | is named in | Related only | one product, for a signal |
  | is | Product → Formulation | is marketed as | Related only | one formulation |
  | may involve | Safety Case → Batch | may be involved in | Related only | Many |
  | aggregates | Signal → Safety Case | is aggregated in | Related only | Many |
  | reports | Submission → Safety Case or Signal | is reported in | Related only | Many |
  | resolves | CAPA → Quality Event | is resolved by | The CAPA is part of the quality event | one quality event |
  | duplicate of | Safety Case → Safety Case | is duplicated by | Related only | one case |
  | informs | Opportunity → Program; Study Concept → Study | is informed by | Related only | Many |
  | belongs to | Study → Program | includes | Related only | one program |
  | aims at | Program or Opportunity → Target Product Profile | is the aim of | The profile is part of the program or opportunity | Many |
  | evaluates | Opportunity → Compound | is evaluated in | Related only | Many |
  | is an option for | Development Option → Opportunity or Program | has | The option is part of its opportunity or program | one parent |
  | is proposed for | Study Concept → Opportunity or Program | has proposed | The study concept is part of its opportunity or program | one parent |
  | plans | Development Option → Study Concept | is planned in | Related only | Many |
  | develops | Program → Compound | is developed in | Related only | Many |
  | explores | Study Scenario → Study Concept or Study | is explored by | The scenario is part of its study concept or study | one parent |
  | uses | Study Scenario → Protocol; Study Budget; Site Selection | is used in | The budget and site selection are part of the scenario; the protocol is related only | one of each |
  | began from | Study → Study Scenario | seeded | Related only | one scenario |
  | simulates | Trial Simulation → Study Scenario or Development Option | is simulated by | The simulation is part of what it simulates | one scenario or option |
  | comes from | Forecast → Trial Simulation | forecasts | The forecast is part of its simulation | one simulation |
  | is measured against | Forecast → Outcome Target | measures | Related only | one target |
  | sets success for | Outcome Target → Opportunity, Study Concept or Study | has | The target is part of what it sets success for | one parent |
  | specified in | Population, Objective, Arm, Intervention, Planned Visit, Assessment → Protocol | specifies | Part of the protocol version | one protocol |
  | defines | Eligibility Criterion → Population | is defined by | The criterion is part of the population | one population |
  | is the estimand of | Estimand → Objective | targets | The estimand is part of the objective | one objective |
  | measures | Endpoint → Objective | is measured by | The endpoint is part of the objective | one objective |
  | requires | Endpoint → Assessment | produces data for | Related only | Many |
  | given in | Intervention → Arm | gives | Related only | Many |
  | administers | Intervention → Formulation | is administered as | Related only | one formulation |
  | performed at | Assessment → Planned Visit | performs | Related only | Many |
  | scheduled from | Visit → Planned Visit | schedules | Related only | one planned visit |
  | proposed in | Proposed Site → Site Selection | proposes | The proposed site is part of the selection | one selection |
  | proposes | Proposed Site → Site | is proposed as | Related only | one site |
  | contributes to | Contribution → Protocol | has | The contribution is part of the protocol | one protocol |
  | is about | Design Signal → a design or plan object | has | The signal is part of the object it is about | one object |
  | decides on | Decision → Opportunity, Study Concept or Study | is decided by | The decision is part of what it decides on | one parent |
  | chooses | Decision → Development Option or Study Scenario | is chosen by | Related only | one choice |
  | justified by | Eligibility Criterion → Assay Result or Safety Case | justifies | Related only | Many |

- **Lifecycles.** Each type's first state dimension is its lifecycle (platform spec section 3.1), and an object's journey is drawn from it (platform spec section 5.1). Its values, in order, are the main path; an exit ends the journey off it, leaving from a named stage where the methods make that certain:

  | Type | Main path | Exits, and where they leave from |
  |---|---|---|
  | Compound | designed, synthesized, tested, candidate | retired, from any stage |
  | Assay Result | valid | invalidated, from valid |
  | Experiment | planned, in progress, complete | |
  | Simulation | queued, running, complete | failed, from running |
  | Formulation | draft, under test, approved, obsolete | |
  | Process | draft, validated, superseded | |
  | Batch | planned, in production, complete | |
  | Study | planned, enrolling, active, closed, locked | |
  | Protocol | draft, in review, approved, superseded | |
  | Site | selected, activated, closed | |
  | Patient | screened, consented, randomized, completed | withdrawn, from any stage |
  | Visit | scheduled, completed | missed, from scheduled |
  | Data Record, Adverse Event | entered, verified | |
  | Data Query | open, answered, closed | |
  | Safety Case | received, triaged, assessed, reported, closed | |
  | Product | investigational, approved | withdrawn, from any stage |
  | Signal | detected, under evaluation, confirmed | refuted, from under evaluation |
  | Submission | draft, in review, submitted, acknowledged | |
  | Quality Event | open, investigating, CAPA assigned, closed | |
  | CAPA | planned, in progress, effective | ineffective, from in progress |
  | Medical Inquiry | received, answered, closed | |

  A Study's lifecycle is its status; its phase is a second dimension. A case closed without being reported, such as a merged duplicate, shows reported as skipped.
- **Drafting instructions.** The instructions a model follows to draft a case narrative are in `methods.ttl`, with the method. They ask for an ICH E2B(R3) case narrative built only from the records given, with what is not recorded said plainly, the patient never called a subject, and identifiers instead of names.
- **Reactions.** A case's reactions, and a signal's reaction, are SKOS concepts mapped to NCIt. They stand in for MedDRA preferred terms, the standard for coding reactions, until MedDRA is licensed.
- **Terminologies.** NCIt first, because it is free. Every NCIt mapping was checked against the NCI Thesaurus service; the Design and Plan mappings (Population, Estimand, Arm and its roles, Endpoint, Intervention, Planned Visit, Eligibility Criterion and its kinds, objective levels and patient-reported endpoints) on November 20, 2026. Opportunity, Development Option, Study Concept, Study Scenario, Trial Simulation, Forecast and the planning types have no NCIt match and are minted here. CDISC USDM mappings follow with protocol export. MedDRA and WHODrug follow once licensed.
- **Works across.** Each role's contained types it works across are in `roles.ttl`, as `p:worksAcross` (section 6).
- **Tests** keep the ontology and this spec in step: every object type, state value and method in sections 2 to 4, and every Design and Plan object type and state value in section 3.5, must exist in the ontology, and the journeys' preconditions are tested against small example graphs.

---

## 10. Journeys

Each journey runs the full core loop (platform spec section 4).

### J1. From trial adverse event to expedited report
**Persona:** Clinical Data Manager, then Drug Safety Physician.

1. **Orient.** The Clinical Data Manager sees the study with open queries and a new serious adverse event surfaced as a starting point.
2. **Find.** They open the adverse event.
3. **Choose.** Report to safety is offered. Changing the event's details is not, because the record is verified (rule 4).
4. **Declare.** "Send this to safety."
5. **Compose.** A view confirms the patient, event and seriousness, and previews the Safety Case that will be created.
6. **Commit.** The Safety Case is created in received, linked to the Adverse Event. The change is logged.
7. **Continue.** The case is the Drug Safety Physician's work now, so no next step is offered to the Clinical Data Manager for it (platform spec 5.4, Next steps). The physician sees it at the top of their To do, ranked by its reporting deadline. As they triage, assess and prepare the expedited report, each commit offers them the next (J14).

### J2. From safety signal back to the molecule
**Persona:** Drug Safety Physician, then Computational Chemist.

1. **Orient.** The physician sees a detected Signal on a Product.
2. **Find.** "Show me the cases behind this signal."
3. **Choose.** Evaluate signal is offered.
4. **Declare.** "I think this is real. Confirm it and tell the research team."
5. **Compose.** The view lists the aggregated cases, their causality and a draft rationale for review.
6. **Commit.** The Signal is confirmed.
7. **Continue.** The follow-up is the Computational Chemist's: following Product to Formulation to Compound, generate analogs that keep efficacy and lower the risky property. How it reaches them is open (platform spec section 9); it is not offered to the physician, who may not run it.

### J3. From manufacturing deviation to quarantine
**Persona:** Quality Lead.

1. **Orient.** A Batch shows deviation risk high, surfaced from production analytics.
2. **Find.** The Quality Lead opens the Batch.
3. **Choose.** Release batch is not offered, because a Quality Event is open. Quarantine and Open quality event are offered.
4. **Declare.** "Hold this lot and find out who is affected."
5. **Compose.** A view previews the quarantine and lists every patient who received the batch and every Safety Case that may involve it.
6. **Commit.** The Batch is quarantined. The open Quality Event moves to investigating and a CAPA is assigned.
7. **Continue.** With a connected model, the Quality Lead's next steps may offer the work waiting on the quality event raised on the batch, such as Start investigation, as what the quarantine makes pressing. Without one, only what the quarantine itself opened is offered. Reviewing the linked cases is the Drug Safety Physician's work, and is not offered to the Quality Lead.

### Edge case: unblinding inside J1
In J1, the Drug Safety Physician needs the patient's arm to assess causality. The study is blinded.

No code handles this case. The Act agent sees Unblind patient is gated by policy. The Guard agent reads rule 2 in section 7, checks that the Safety Case is triaged as serious and unexpected, and allows the unblinding for this patient only. The physician then assesses causality and prepares the expedited report. If the event were non-serious, the Guard would block it and explain which condition failed. The Clinical Data Manager still cannot see the arm.

A second candidate edge case: the same adverse event arrives twice, once from the trial and once as a medical inquiry. The Find agent proposes Flag duplicate by similarity. The physician confirms the link, then merges.

### Inspection
In any journey, any persona can ask "why am I seeing this?" on any view or element. The platform shows the `because` of each view node, the graph object it binds to, the method and its precondition, and the business rule that allowed or blocked it. This satisfies the inspection requirement in section 6 of the platform spec.

### J7. Evolving the structure
Structure Steward, then Clinical Operations Lead. Study scenarios sometimes wait on a budget decision, and teams have been writing "on hold" in the scenario's change. The Steward asks the chat to add an on hold status to study scenarios. The model drafts a change set with one operation, add a value to the Study Scenario status value set, and its impact shows: no object moves, nothing stops conforming, and Compare study scenarios' precondition names the statuses it allows, so a scenario on hold cannot be compared. The Steward proposes it. It waits on To do for the owners of study scenarios; the Clinical Operations Lead reads the impact and approves. The Steward applies it, and the new status appears at once wherever study scenarios' statuses are shown or chosen, such as each scenario's lifecycle stages. The Steward then rolls it back, which is allowed because no scenario holds it yet. Without a connected model, the Steward makes the same change set through forms.

### J8. Granting access
Access Steward, then a second Access Steward. Marcus Bell, the Clinical Operations Lead, is to cover data management for the Phase II study through its lock.

1. **The grant.** Kai grants Marcus the Clinical Data Manager role, from November 1 until June 30, with why. The role reaches patients, visits, data records, data queries, adverse events and safety cases, which none of Marcus's holdings do, so the grant waits: it gives Marcus nothing yet, and it is on the other Access Steward's Home. Kai cannot approve it, and could not have granted a role to himself.
2. **Approval.** Amara reads the grant, its reason and what it would let Marcus reach, and approves it. Marcus's Home now greets him as Clinical Operations Lead and Clinical Data Manager, with the data management work beside his own; every act records the role it used.
3. **Ending.** The study locks early. Kai ends the holding with its last day and why; it needs no approval. After that day Marcus reaches no patient data again, and the holding stays on record, so who held what on any day can be read back.

### J9. Changing what a holding grants
Access Steward, then a second Access Steward. The sponsor wants one person to lock each study, and one monitor unblinded to check drug accountability at the sites.

1. **Narrowing.** Ben Okafor is a Clinical Data Manager, and the study's lock is to be another's. Kai changes Ben's holding: he unchecks Lock study, and says why. Nothing widens, so it takes effect at once. Ben now holds the variant "Clinical Data Manager without Lock study", made by the change; his old holding ended yesterday, and the new one replaces it from today, so the record still says what he held on any day. Lock study is no longer among Ben's methods.
2. **The same difference.** Any other Clinical Data Manager changed the same way joins the same variant, not a new one: a variant is its difference, so its holders are counted together.
3. **Widening, approved.** Priya Natarajan, a Clinical Research Associate, is to be the study's unblinded monitor, checking drug accountability at her sites. Kai checks See assigned arm on her holding, with why. The assigned arm is sensitive and none of her holdings sees it, so the change waits for Amara, and Priya keeps her current holding meanwhile. Amara approves it: Priya moves to the variant that also sees the assigned arm, and her old holding ends.
4. **What cannot be.** Kai cannot leave Ben able to close data queries while reaching none; the change is refused, with why. Nobody changes their own holding.

### J10. Learning from variants
Access Steward, then Structure Steward. Over the year, the sponsor's monitors have been given Re-query one by one, so they can reopen an answer to their own query that does not resolve it.

1. **What the counts say.** Kai's Home shows two suggestions to review. Three of the four Clinical Research Associates hold the variant "Clinical Research Associate who also runs Re-query", so it is common; Dev Raman alone holds "Drug Safety Physician who does not unblind", so it is held by one.
2. **Dismissed, with why.** Dev's variant is by design: the sponsor lets one physician per study unblind. Kai dismisses that suggestion and says so. It is not raised again while Dev alone holds the variant.
3. **A new default, proposed.** Kai runs Make it the default on the other suggestion, with why. It drafts a change set with one operation, change the Clinical Research Associate's defaults to the variant's permissions, and proposes it. Kai cannot approve it: he drafted it, and roles are the Structure Steward's.
4. **Nobody's access changes.** Noor Rahman reads the impact: Re-query becomes part of the role; the variant merges into it, so its three holdings hold the role itself; Priya Natarajan's holding of the role moves to a new variant, "Clinical Research Associate without Re-query", so she keeps exactly what she had. Noor approves and applies it, and the roles ontology moves to its next minor version.
5. **The odd one out.** Priya now holds her variant alone, so a review is suggested. Kai changes her holding, checking Re-query, so she holds the role, and the suggestion is withdrawn.
6. **What cannot be.** Noor cannot roll the change set back once Priya's holding has changed, since that would change what her holding grants.

### J11. From permissions to roles
Access Steward, then a second Access Steward. Hana Ito joins the sponsor as a monitor from a CRO, whose system listed what she could do there.

1. **A match for Hana.** Kai makes a role match for Hana, with why. He enters her permissions from the CRO's list: the form already reaches every type that holds no personal data, so he adds patients, visits, data records, data queries and adverse events, and Verify data record, Verify adverse event, Raise query and Re-query.
2. **The closest role.** The match proposes one holding: the existing variant "Clinical Research Associate who also runs Re-query", one permission from the role. A person who also wrote protocols would be proposed a second holding, as Medical Writer, rather than one large variant.
3. **Granted, then approved.** Kai grants the proposal from today, with why. It reaches patient data that none of Hana's holdings do, so it waits for Amara, who approves it, as in J8.
4. **Too far.** A list that matches no role, such as reaching only patients, proposes nothing: the match says which role was closest and how far it was.

### J12. Importing a CRO's people
Access Steward, then a second Access Steward. Northbridge CRO sends the export of its electronic data capture system for the monitors joining the Phase II study.

1. **The mapping.** Northbridge's system is an outside system with two grants already mapped: EDC Monitor to what a Clinical Research Associate does, and EDC Re-query to running Re-query. Its third grant, EDC Site Admin, is not mapped.
2. **The import.** Kai imports the export, with why. It lists three people. Two are new to the graph and are added with their names and emails; each gets a role match. One holds EDC Monitor and EDC Re-query, and is proposed the existing variant "Clinical Research Associate who also runs Re-query"; the other holds EDC Monitor only, and is proposed the role. The third also holds EDC Site Admin: the import names her and that grant, and makes no match.
3. **Mapping the third grant.** Kai drafts a change set mapping EDC Site Admin to editing sites. Amara approves and applies it, since nobody approves their own. Kai imports the same export again: the two whose matches wait are skipped, and the third person gets her match.
4. **Granted one by one.** Kai grants each proposal; those that reach patient data wait for Amara, as in J8.

### J13. A CRO's data manager leaves
Access Steward. Meridian Clinical, a second CRO, runs data management for other studies of the sponsor. In October its export listed two data managers, Lena Park and Rafael Costa, and each was granted the CRO Data Manager role from it. Its export for December lists Lena only.

1. **The import.** Kai imports the December export, with why. Lena is listed with the same grant as in October, so she is unchanged and skipped. Rafael is missing: the import names him, and proposes ending his CRO Data Manager holding, the one that came from Meridian's import. One of two is not more than half, so the import does not ask Kai to confirm.
2. **Ending it.** Kai ends Rafael's holding from the proposed ending, with his last day and why. It takes effect at once: ending narrows access, so it does not wait for Amara. From the next day, Rafael can do nothing.
3. **What stays.** Had Rafael also held a role granted by hand, the import would have shown it beside him and left it for Kai to judge.

### J14. Next steps through a safety case
Drug Safety Physician. Chloé Martin opens SC-004 from her To do: a case received from a medical inquiry about the investigational product, reporting drug-induced liver injury and a skin rash. Each commit offers her the next steps it opened, where she is (platform spec 5.4, Next steps). She never goes looking for them, and no screen joins the case, its report and its review together.

1. **Triage.** Chloé triages SC-004 as serious and unexpected. The outcome says so, and the next steps offer Assess SC-004, since its workflow is now triaged; with a model, it says why, such as a serious, unexpected case needing causality before its reporting deadline. Generate narrative may be offered too, now that the case is triaged.
2. **Assess.** She chooses Assess SC-004 from there and records causality as probable. The next steps offer Prepare expedited report on SC-004: it is assessed, serious, unexpected and probable, and nothing reports it yet (rule 1).
3. **Prepare.** She chooses it. The new Submission is in draft, prepared by her, and the next steps offer Send for review on it: an object the commit created, one relationship from the case.
4. **Send for review.** She sends it to Dev Raman for review. Approving it is someone else's work, since she prepared it (rule 5), so no next step is offered for it; it reaches Dev's To do. The outcome says where it went, under Handed on: Submit on the submission is with Dev Raman, the reviewer she named, and it is not hers because she prepared it, so someone else must submit it.
5. **Nothing else.** Had she triaged it as non-serious and expected, Assess would still be next; Prepare expedited report would never be, because its precondition would not hold.

### J15. Adding to a new patient
Clinical Research Coordinator. Sam Whitfield enrolls a new patient at their site, then gives the patient their first visit, without going to find where visits are added (platform spec 5.4, Next steps).

1. **Add a patient.** Sam opens the Phase II study and adds a patient from its Patients tab. The new patient holds nothing yet.
2. **Add Visit is offered.** The outcome's next steps offer Consent, the task the new patient opened, then Add Visit to the new patient: the patient was just created, a patient contains visits, and Sam may create them at their site. Data records, adverse events and data queries are contained too, but are not offered: they come only through methods.
3. **Add the visit.** Sam chooses it. The visit form opens with the patient already given, as from the patient's Visits tab, and Sam names the visit and commits.
4. **Nothing handed on.** Nothing the change opened is someone else's, so Handed on does not appear.

### External agent
CRO Data Manager, Clinical Operations Lead, then the agent. Northbridge CRO runs data management for the Phase II study at two of its three sites.

1. **Registration.** The CRO Data Manager registers Northbridge's query agent: its role, its client at the identity provider and its ceilings. It cannot act yet. It waits on the Clinical Operations Lead's Home, who approves it.
2. **Work.** The agent gets a token with its own key and connects over the Model Context Protocol with no UI. It lists the open data queries it can see: only those at Northbridge's two sites. The third site's query does not exist for it, not even in a count. It reads each query and its record, and answers them from its organization's records, giving a reason each time.
3. **A proposal.** It closes an answered query. Closing is final, so this becomes a proposal on the CRO Data Manager's To do. They read the agent's reason and confirm it, and the commit is theirs, recorded as proposed by the agent.
4. **The record.** Everything the agent did, read and proposed is on its page, each commit with its version, its reason and who answered for it at the time.
5. **The off switch.** The Clinical Operations Lead suspends the agent with a reason. Its next request is refused. A runaway loop would have paused it on its own.

Everything the agent does is checked by the same policy and appears in the same log as a person's actions.

---

## 11. Seed Graph

Small and fictional. Used for development and automated testing, and enough to run every journey. It is never mixed with real records.

- One research program with 5 compounds, including 1 candidate and 2 analogs.
- 1 formulation of the candidate, 1 validated process and 3 batches. One batch has high deviation risk.
- 1 blinded Phase II study, enrolling, at 3 sites with 12 patients and 2 arms: 10 randomized, 1 consented, 1 screened.
- The study's protocol in three versions: 1.0 superseded, 2.0 approved and in force, and 3.0, a draft amendment that adds a Week 16 safety visit and waits to be sent for review.
- 30 visits: 2 completed for each randomized patient, and a third scheduled around November 12, 2026, two of them overdue.
- 40 data records: 14 entered and awaiting source data verification, the rest verified. 8 queries: 3 open, 3 answered, 2 closed.
- 5 adverse events: 2 reported to safety and awaiting reconciliation, 1 serious and not yet reported (J1), and 2 new from the site awaiting verification, one of them serious.
- 6 safety cases, including 1 duplicate pair, linked to 1 investigational product, each coded with its reactions.
- 1 approved product, the comparator for signal detection, with 20 closed historical cases. All are post-market reports, so they originate from neither a trial nor an inquiry in the seed.
- 1 detected signal aggregating 3 cases.
- 1 open quality event and 1 submission in draft.
- Eight people, one for each persona of the three domains, plus a second Drug Safety Physician so a submission can be approved by someone other than its preparer (rule 5), who holds the role as a variant (below).
- **Outside agent.** Northbridge CRO, a contract research organization, assigned to the Phase II study at its first two sites from the study's start, under contract NB-2026-014 of December 18, 2025. Its CRO Data Manager, Mira Castellanos, registered its query agent, which the Clinical Operations Lead approved; it is active, with the platform's default ceilings, and has proposed closing one answered query, Q-04, which waits for Mira (the External agent journey, step 3). The Clinical Research Coordinator is assigned to the first site, and the Clinical Research Associate monitors the first two.
- **Design and Plan.** One active program for the candidate, with an endorsed target product profile; the Phase II study belongs to it. Three opportunities: a new asset, evaluating discovery's two analogs of the candidate, with a draft target product profile, an agreed target for the chance of success and two development options, one simulated; a parked new indication, psoriatic arthritis, with its decision; and a scientific question outside any program, on liver monitoring across the class.
- Two study concepts: first-in-human for the new asset's lead analog, planned by its first option, and VELOCITY-3, the Phase III study concept for the program. VELOCITY-3 has three outcome targets (last patient in, probability of success, total cost) and three study scenarios: a baseline and two copies, each changing one lever. Each uses a draft protocol, a study budget with a 45 million US dollar ceiling, and a site selection. Ten proposed sites stand for 250 sites in five countries, each with its equipment, start-up and monthly cost; the Irish, Polish and Brazilian sites have no MRI.
- All three protocols are structured; the two variants are copies of the baseline with their one change, prior biologic use allowed or hand MRI dropped. The baseline protocol: a population with 7 eligibility criteria (one not yet testable), 3 objectives with a complete estimand for the primary, 4 endpoints, 2 arms with their interventions, 6 planned visits and 6 assessments, one with no recorded purpose. Two contributions, one awaiting confirmation.
- VELOCITY-3's three study scenarios are each simulated once in the seed, by the biostatistician on November 19, 2026, for all six study measures, so they can be compared and one selected straight away (J-series, Compare study scenarios). The simulations and their forecasts are the reference trial model's own output, written by Run trial simulation and kept as seed data, never invented: a test runs the model again on the same scenarios and assumptions and checks every figure. With 35 and 46 percent response and 15 percent dropout, the baseline (TS-1) misses its 18-month target and its ceiling: 19.6 months and 53.6 million US dollars; allowing prior biologics (TS-2), at a 33 percent screen failure rate and 43 percent response, enrolls in 16.8 months but falls to a 47.5 percent chance of success and is still over its ceiling; dropping hand MRI and adding Poland and Brazil (TS-3) meets every target: 14.6 months, 37.7 million and 72.1 percent. The budgets carry the totals and fits the simulations set. Running a scenario again makes its seeded forecasts out of date, as any rerun does. The new asset's development option has one seeded simulation with three forecasts, from a portfolio model not yet connected. Four design signals raised: on an exclusion criterion and on hand MRI, and, from the simulations, on the Irish sites of the baseline and the prior-biologic scenario, which cannot perform hand MRI.
- The Phase II study runs one study scenario of its own, using its draft amendment (J5).
- Six more people, one for each Design and Plan persona.
- **Many hats and a variant** (platform spec 3.3). Rosa Ferreira holds two roles, Clinical Scientist and Medical Writer, as one person often does in a small team: she shapes a study and writes its protocol, with the union of both roles' permissions and both roles' metrics on her Home. Dev Raman, the second Drug Safety Physician, holds the role as a variant that does not unblind: the sponsor lets only one physician per study unblind, so the variant removes Unblind patient. The variant is named "Drug Safety Physician who does not unblind" and is identified by that one difference.
- One Structure Steward, Noor Rahman, and no change sets: the structure starts as the repository's files publish it (J7).
- **Holdings** (platform spec 3.3, Who changes access). Two Access Stewards, Kai Nakamura and Amara Osei, work in the sponsor's IT. Every person's roles are written as holdings granted from the deployment's start, January 5, 2026, with why. One grant waits (J8): Kai has granted Marcus Bell, the Clinical Operations Lead, the Clinical Data Manager role from November 1, 2026 until June 30, 2027, to cover data management for the Phase II study through its lock. It reaches patient data that none of Marcus's holdings do, so it waits for Amara.
- **Variants to learn from** (J10). Three more Clinical Research Associates, Lucía Gómez, Omar Farouk and Yuki Tanaka, monitor sites of other studies, not modelled here. Lucía and Omar have held the variant "Clinical Research Associate who also runs Re-query" since March 2, 2026, and Yuki since November 16, so it is common, held by three of the role's four holders, and growing. Two suggestions are open: that variant, common, and Dev Raman's, held by one.
- **A newcomer to map** (J11). Hana Ito, a monitor joining from a CRO, holds no role yet.
- **An outside system** (J12). Northbridge's electronic data capture system, with EDC Monitor and EDC Re-query mapped and EDC Site Admin not, and an export of three people, two of whom the graph does not hold.
- **An earlier import** (J13). Meridian Clinical's electronic data capture system, with its Data Manager grant mapped to what a CRO Data Manager does, imported on October 1, 2026 from an export listing Lena Park and Rafael Costa. Each was granted the CRO Data Manager role from that import's proposals, from October 5, 2026. Its December export lists Lena only.
- **Vital signs for the Phase II study.** Its protocol in force (PROT-2) plans three visits, at weeks 4, 8 and 12, each with a vital signs assessment that measures blood pressure; each patient's visit is scheduled from one. One vital signs dataset in SDTM VS, with one version cut on November 20, 2026, as a Dataset-JSON file: blood pressures for the twenty completed visits, one diastolic pressure not sent and one systolic pressure of 310 mmHg, so a check finds one of each.

All names, compounds, products, sites, lots, studies and people are invented. Product names, such as Velcorin and Duxalate, belong to no real medicine.

The seed graph is `data/life-sciences/seed.ttl`, under `https://example.org/pablo-data/`. It starts each journey at its first step:

| Journey | Starts with |
|---|---|
| J1 | The serious, unexpected adverse event, verified and not yet reported to safety |
| J2 | The detected signal on the investigational product, aggregating three cases |
| J3 | The batch with high deviation risk, complete, pending quality, with the open quality event raised on it |
| Duplicate edge case | Two cases for the same event, one from the trial and one from a medical inquiry |
| External agent | The agent's proposal to close Q-04, waiting on its CRO Data Manager's Home and To do |
| J8 | Kai's grant of the Clinical Data Manager role to Marcus Bell, waiting for a second Access Steward |
| J9 | Ben Okafor's and Priya Natarajan's holdings as the canonical Clinical Data Manager and Clinical Research Associate, granted from January 5 |
| J10 | Two open suggestions on Kai's Home: the monitors' Re-query variant, common, and Dev Raman's variant, held by one |
| J11 | Hana Ito, holding no role, with no role match yet |
| J12 | Northbridge's outside system, two of its three grants mapped, and its export, not yet imported |
| J13 | Meridian's October import, Lena's and Rafael's holdings granted from it, and its December export, not yet imported |
| J14 | SC-004, received from a medical inquiry about the investigational product, not yet triaged, on Chloé's To do; Dev Raman, a Drug Safety Physician who may submit |
| J15 | The Phase II study, with Sam Whitfield assigned to its first site as Clinical Research Coordinator |
| Signal detection | Run signal detection on the investigational product finds one new signal, for skin rash, in 4 cases. Drug-induced liver injury already has SIG-1, so it is not detected again |

Patients, visits, data records, data queries, adverse events, safety cases and medical inquiries hold personal health data, as do the platform's data points. A data query is a question and its answer about one patient's record. The ontology marks them, and the gateway records every read of them. No property in this ontology identifies a person directly: patients are known by study codes, such as PT-03, and staff by their names as users of the platform. So nothing is marked `p:identifiesPerson` yet; free text, such as a reporter's note or a medical inquiry, may still name someone (platform spec section 9).

---

## 12. Open Questions

- Should the platform remind the Clinical Data Manager when a study's reported enrollment (section 6, Briefings) falls behind the patients randomized, or keep it in step by itself?
- Who should approve the two Study briefings? Their 1.0 is marked approved on the day the sponsor of this template accepted their answer key; the Clinical Data Manager owns them, and has not reviewed them in the application, which cannot yet approve one.
- Which briefings come after Study: Safety Case for the Drug Safety Physician, and Batch for the Quality Lead?
- Should a fourth persona represent the regulator, consuming Submissions through the gateway?
- Which LOINC codes map Blood Pressure and its components? They could not be checked at their source when the measure was built, so none is declared yet.
- Should Data Record become a data point, a reference to a value in a dataset version, now that values live in datasets (platform spec 3.2)?
- Who owns the roles, so approves a change to a role's defaults? The Structure Steward does until the domain names an owner, perhaps the Access Steward together with the head of the function the role serves.
- Who owns the types nobody creates or edits, such as adverse events, safety cases, forecasts and design signals? Until the domain names an owner for each, the Structure Steward approves changes to them (platform spec section 3.7).
- Should post-market cases (after approval) be in scope, or only trial cases?
- Which models back Run simulation and Generate analogs, and how are they validated for their intended use? Until one is connected, the gateway refuses both. Generate narrative is drafted by Claude Opus 5.5 where a deployment connects it.
- Should signal detection move from PRR to a Bayesian method, such as the empirical Bayes geometric mean or the information component, once the case volume supports it?
- When a later run finds new cases for a reaction that already has a Signal, should it add them to that Signal?
- On what schedule does signal detection run, and who is notified of a scheduled run's outcome?
- Which systems of record does each domain integrate first?
- Who runs Sign experiment, Invalidate result and Start CAPA? No persona in section 6 does yet.
- Can a merged safety case be separated again? If not, Merge duplicate is marked irreversible, so its commit is a point of no return (section 6, Problem classes).
- Should a visit's window, rather than a single date, set its deadline, as protocols define visit windows?
- Should sites assign their own coordinators, from their delegation logs? That needs sites modeled as organizations with their own people, and a site lead persona; until then the Clinical Operations Lead assigns everyone.
- Should an organization's assignment also name its data processing agreement, beside its contract, so the record of its agents' reads can be checked against both?
- What ceilings suit a query agent? The platform's defaults are a start; a sponsor may know its CROs' volumes.
- Comments and design signals should share one annotation model, attached to any object (section 3.4.6). The platform spec has none yet. Should it be added there, domain-free, before Design and Plan builds on it?
- Copy study scenario, Approve study concept and Pursue opportunity copy an object together with its parts. The platform spec's effects create and change objects but do not copy them. How is a deep copy declared?
- A protocol has two faces, a readable document and a connected model. The platform spec composes views of objects, not a document that people write in. What does the experience layer need to offer a document view of an object and its parts?
- A trial simulation runs on a study scenario as it stood at one moment, read from object history. Should the platform spec define reading a set of linked objects as of a moment, so the snapshot can be reproduced and inspected?
- Which models and historical study data back Run trial simulation, and how is each validated for its intended use? Until one is connected, the gateway refuses it, as it refuses Run simulation.
- Which models back Import protocol, and how is a proposed mapping checked?
- Should design objects belong to one protocol version and be copied when it is amended, as USDM study versions do, or be versioned one by one? Copying keeps each version a complete, signed whole and is recommended.
- The reference trial model's rates, costs and gamma shape are illustrative. Which historical study data should calibrate it, by indication and country, and when does a sponsor's validated model replace it?
- Which outcome measures does the business define beyond the nine in section 3.5, and should a study concept's targets pass to the study it seeds?
- Portfolio decisions weigh commercial value, such as risk-adjusted net present value, as well as chance of success, time and cost. Which commercial data and which persona (new product planning, health economics) bring value into a development option's forecasts?
- How does discovery hand a candidate to the portfolio? Which Scientific Innovation results (assay results, simulations, the candidate's stage) should an opportunity draw on, and should a target product profile set the criteria a compound must meet to be promoted to candidate?
- Investigator-initiated study proposals, submitted by outside investigators to medical affairs, are a different kind of study concept. Do they belong in this model, and with which persona?
- Where do clinical supply, risk-based quality and feasibility surveys fit: as further elements of a study scenario, or as plans that follow the selected one?
- How are patient burden and site burden scored? Counting visits and procedures is a start; published scores weight invasive procedures and time on site.
- Program is a type here and also a word used elsewhere in the company. Does it mean the same thing everywhere it is used?
- Some effects are not yet declarative: re-evaluating promotions after a result is invalidated, merging cases, running a simulation model, generating analogs and suggesting follow-up. Drafting a narrative is now declared, as a drafting effect, and detecting signals as a disproportionality analysis (platform spec section 3.4). The ontology describes them in words, and the gateway will implement them. How should they be declared?

---

## 13. Version Log

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-08 | First domain spec: three domains, cross-domain links, four personas, three journeys, edge case, external agent, seed graph. |
| 0.2 | 2026-11-08 | Closed state gaps the journeys hit: expectedness set at triage so unblinding can precede assessment; added Flag duplicate, Close case, Send for review, Refute signal, Start investigation; Submit marks cases reported; Adverse Event gets an entry state; added Inspection. Renamed Subject to Patient under the patient centricity rule, with participant as the label for studies without a disease state. |
| 0.3 | 2026-11-08 | Reframed for platform development. Added Regulatory Obligations (section 8). Replaced the signal detection stub with Run signal detection. Added Start CAPA, Record CAPA outcome and Close quality event so a held batch can be released. Named who approves submissions. Seed graph scoped to development and testing. |
| 0.4 | 2026-11-08 | Added the Ontology section (9) and renumbered later sections. Closed gaps found while modeling: Triage takes seriousness and expectedness, Patient is enrolled in a Study, Arm and Arm visibility are separate dimensions, Safety Case has a receipt date, Submission records who prepared it and its due date, Record CAPA outcome takes the outcome. External agents may answer and close queries. Two open questions. |
| 0.5 | 2026-11-09 | Namespace renamed to `https://w3id.org/lsh-platform/life-sciences#`, following the platform spec. |
| 0.6 | 2026-11-09 | Seed graph: file, namespace, people, and where each journey starts. Named the object types that hold personal health data. |
| 0.7 | 2026-11-09 | Personas are the canonical roles, with their default permissions; organizations may vary them and people may hold several. |
| 0.8 | 2026-11-09 | Works mainly in sets each role's work domains. Added To do settings: on-demand methods, urgent values and deadlines. Prepare expedited report requires that no submission reports the case yet. |
| 0.9 | 2026-11-11 | Added each method's interaction archetype (section 6). Run simulation and Run signal detection run in the background. |
| 0.10 | 2026-11-11 | The meaning of each signed method's signature. |
| 0.11 | 2026-11-11 | Cases and signals carry coded reactions. Added rule 7, signal detection by disproportionality with Evans criteria; Run signal detection runs it in the background. Run simulation is refused until a model is connected. The seed adds an approved comparator product with 20 historical cases. Four open questions. |
| 0.12 | 2026-11-12 | Generate narrative is declared as a drafting effect with its instructions; accepting the draft sets the case's narrative. Generate analogs is refused until a generative chemistry model is connected. |
| 0.13 | 2026-11-12 | Added the Clinical Research Coordinator and Clinical Research Associate personas. New clinical methods: Complete visit, Record missed visit, Record data, Record adverse event, Verify data record, Verify adverse event, Re-query and Reconcile adverse event. Visits are scheduled with deadlines; adverse events carry verbatim terms and can be reconciled. The seed fleshes out clinical work for each clinical role. Two open questions. |
| 0.14 | 2026-11-13 | Every type titles its objects from a template (section 9), and the seed carries the names they need: compounds, products, the study, sites, lots, visits, queries and inquiries. Methods that create objects record the text their titles use. |
| 0.15 | 2026-11-14 | Relationships read both ways, with containment and at-most-one ends where the domain is certain (section 9), so every object opens with its overview and tabs. |
| 0.16 | 2026-11-14 | Added Protocol to Clinical Development, mapped to NCIt Study Protocol (C70817): versions with a status lifecycle, conducted under by a study and amended by the next version, with Send protocol for review, Approve protocol (signed) and Amend protocol (on demand), run by the Clinical Data Manager. The seed carries VELOCITY-2's protocol in three versions. Added by ontology and seed alone. |
| 0.17 | 2026-11-14 | Report to safety takes a note to safety, recorded on the new Safety Case. Free-text and link inputs are marked as about each object, except a simulation's model type and analogs' target property, so a batch of their method runs one after another (Interaction archetypes, Run for many objects). |
| 0.18 | 2026-11-15 | No property identifies a person directly, so none is marked as identifying one for a model answering questions; free text may still name someone. |
| 0.19 | 2026-11-20 | Added section 3.4, Design and Plan, specified and not yet built: what a design starts from and decides, what a plan decides, and proposed object types, relationships, methods, rules D1 to D8, personas, cross-domain links, journeys J4 to J6, a seed and regulatory obligations. Six open questions. |
| 0.20 | 2026-11-20 | Section 3.4 follows the design note Authoring the Protocol as Structure: Program, Concept, Scenario and Study frame the work; protocol objects are the design; a triad of protocol, budget and site plan is forecast together from historical study data; contributions, design signals and decisions carry the people. Practice fills the gaps the note leaves, marked from practice. Rules D1 to D11, a Medical Writer persona, journeys J4 to J6 and the seed are rewritten. Eight open questions replace the six of 0.19, three of them for the platform spec. |
| 0.21 | 2026-11-20 | Design and Plan is built as a work domain: its 22 object types, state dimensions and relationships (sections 3.5 and 3.6) are in the ontology, with titles, NCIt mappings checked at the source, four personas and a seed. Section 3.4 frames the offering as simulating a trial before it runs, in three spaces: protocol authoring, trial simulation and concepts. Scenario is renamed Study Scenario, with protocol, study budget and site selection; Trial Simulation produces Forecasts measured against Outcome Targets. Methods are specified in section 3.7, not yet built. Send protocol for review now refuses a concept's protocol (rule D1). Open questions updated. |
| 0.22 | 2026-11-20 | Navigation lists entry types (platform spec 0.31): in Design and Plan, Programs and Concepts. Study scenarios open inside their concept or study; endpoints are part of their objective; interventions and assessments of their protocol; contributions of their protocol; design signals of the object they are about; target product profiles of their program; a scenario's budget and site selection of the scenario. Each role names the contained types it works across, so clinical, safety, quality and discovery navigation is unchanged. Section 3.6 shows where each object lives. |
| 0.23 | 2026-11-20 | Portfolio and asset decisions join Design and Plan. Concept (0.21–0.22, not yet merged) is replaced by Opportunity, a new asset from discovery, a new indication or a scientific question across programs, with Development Options simulated for chance of technical and regulatory success, time to submission and cost; and Study Concept, in its industry meaning, holding study scenarios until governance approves it. Section 3.4.2 lays out the stages from discovery to protocol and who works each. Two personas: Portfolio Strategist and Program Leader. Methods, rules, journey J7, seed and four open questions follow. |
| 0.24 | 2026-11-20 | The study scenario's three elements and how they move each other (section 3.4.4), the outcome measures a sponsor can simulate, and the reference trial model: a transparent, seeded Monte Carlo over the scenario's own objects. Run trial simulation is built (section 3.7) as a model run (platform spec 0.32), with the measures chosen as checkboxes. Proposed sites carry their equipment, site count and costs; assessments the equipment they need. The seed's variant protocols are structured, and its study scenarios are simulated live. |
| 0.25 | 2026-11-20 | Compare study scenarios is built as a set method (platform spec 0.33): choose two to four scenarios with the same parent, compare their current forecasts against their targets side by side, choose one with a rationale; the others are set aside and a Decision is recorded on the parent. It replaces the unbuilt Compare and Select study scenario. A forecast that misses its target is urgent. |
| 0.26 | 2026-11-20 | Creating and editing (platform spec 0.34): which types each persona creates and edits, which come only through methods, and which states are classifying. Rule 4 also freezes approved or superseded protocols, locked studies and closed safety cases. |
| 0.27 | 2026-11-20 | Home metrics (section 6): the metrics each persona watches, with their thresholds. |
| 0.28 | 2026-11-21 | Seed: VELOCITY-3's three study scenarios are simulated (TS-1 to TS-3, 18 forecasts, two design signals, budget totals), as the reference trial model's own output, checked against it by a test, so the scenarios can be compared and one selected from the start. |
| 0.29 | 2026-11-21 | Relationships: the inverse labels of is an option for, is proposed for, sets success for, contributes to and is about no longer repeat their object ("has", "has proposed"), so a tab's sentence reads "This program has proposed these study concepts." |
| 0.30 | 2026-11-21 | Compare study scenarios names its commit action Select, so the button reads "Select SSC-3", not the comparison already made. It selects and records the decision; creating the study from the selected scenario is still to come. |
| 0.31 | 2026-11-23 | Design and Plan skills (section 3.9): Simulation assumptions for Run trial simulation and Recommend a study scenario for Compare study scenarios, each with its instructions and reference procedure. A trial simulation records each assumption as a number. Section 3.8 calls its methods methods. |
| 0.32 | 2026-11-23 | The Structure Steward, the platform's own role (platform spec section 3.7), joins the personas with its metrics and a seed person. Who owns each part of the structure, for approving change sets. Journey J7, Evolving the structure. One open question. |
| 0.33 | 2026-11-23 | The Structure Steward watches Deprecated values, not deprecated terms still in use, until derived states are built (platform spec section 9). J7 adds to a value set and shows the new status wherever study scenarios' statuses are shown or chosen. |
| 0.34 | 2026-11-23 | Restored from 0.19 on another branch, lost when the branches diverged: lifecycles (section 9), each type's main path and its exits, with the stage each leaves from where certain. A Study's lifecycle is its status, ahead of its phase. |
| 0.35 | 2026-11-23 | Start a protocol (section 3.9): a skill with three starting points for a new protocol, author from scratch, start from a template or import a protocol document; only from scratch runs now, with the create form. |
| 0.36 | 2026-11-24 | Measures and observations (section 3.10): Blood Pressure as a measure bound to SDTM VS, expected at completed visits from the protocol's assessments; Clinical Development adopts Dataset, Dataset Version and Data Point; the Clinical Data Manager checks a dataset version and watches missing observations and observations not allowed. Seed: PROT-2's vital signs schedule and one VS dataset version. Two open questions. |
| 0.37 | 2026-11-24 | The first domain a persona works in is the one it is mainly in, which groups people in Profile's list. |
| 0.38 | 2026-11-26 | Outside agents (platform spec 0.45): the CRO Data Manager registers its organization's agents and decides their proposals; the Clinical Operations Lead oversees them. The External CRO agent reads only queries, records, visits, patients by code, sites and studies; Answer query acts and Close query proposes. Scope: the CRO's roles by their organization's assignment, the Clinical Research Coordinator and Associate by their own sites. Oversight of service providers added to the regulatory obligations. The External agent journey in five steps. Seed: Northbridge CRO at two sites, its CRO Data Manager and active agent, site assignments. Two open questions closed, two opened. One proposal waits in the seed. |
| 0.39 | 2026-11-26 | Assignments: the Clinical Operations Lead makes, widens and ends them; an organization's names its contract. Sites assigning their own coordinators is the next step, as an open question. The seed's Northbridge assignment names its contract. |
| 0.40 | 2026-12-12 | Access in the platform's layers (platform spec 0.48): every person's role reaches every type, except patient-level clinical data for the Computational Chemist and Portfolio Strategist and personal health data for the Structure Steward; the external agent lists what it reaches. Sensitive properties: the assigned arm, granted to the Drug Safety Physician and the Quality Lead, and the reporter’s note, granted to every person’s role; an inquiry’s question titles it, so it is protected by access instead. What each persona sees is unchanged. |
| 0.41 | 2026-12-12 | The Quality Lead is no longer granted a patient's assigned arm, which it could see once a patient was unblinded: under HIPAA's minimum necessary standard its quality work never needs a patient's treatment. Only the Drug Safety Physician, who alone may unblind, is granted it. |
| 0.42 | 2026-12-12 | Minimum necessary for personal health data (platform spec 0.49), under HIPAA (45 CFR 164.502(b)): each persona reaches only the types of personal health data its methods, metrics and journeys need, listed by name with the reason, and the design, planning, operations, portfolio and research personas reach none. Data queries hold personal health data. The reporter's note is granted to the Clinical Data Manager and the Drug Safety Physician only. |
| 0.43 | 2026-12-12 | Many hats in the seed (platform spec 0.50): Rosa Ferreira holds Clinical Scientist and Medical Writer; Dev Raman holds Drug Safety Physician as a variant that does not unblind. |
| 0.44 | 2026-12-12 | The Access Steward (platform spec 0.51) joins the personas, reaching no personal health data, with a metric for grants awaiting approval. A grant waits for a second Access Steward when it widens a person's access to personal health data or its sensitive properties. Assignments stay with the Clinical Operations Lead. Seed: two Access Stewards, every person's roles as dated holdings, and one grant waiting. Journey J8, Granting access. |
| 0.45 | 2026-12-12 | Changing what a holding grants (platform spec 0.52): the Access Steward changes a holding, moving its holder to a variant; a change that adds personal health data or a sensitive property waits for the second Access Steward. Journey J9, Changing what a holding grants. |
| 0.46 | 2026-12-13 | Learning from variants (platform spec 0.53): this domain's numbers (common at 3 people and half the holders, growing over 90 days, a review of every variant held by one); the Access Steward's metric Suggestions to review; J10, from the monitors' Re-query variant to a new default that changes nobody's access; three more monitors and two open suggestions in the seed; who owns roles, as an open question. |
| 0.47 | 2026-12-13 | From permissions to roles (platform spec 0.54): a role match is close enough at a difference of 6, personal health data counting twice; J11, mapping a monitor joining from a CRO to the Re-query variant, granted with a second approval; Hana Ito in the seed, holding no role. |
| 0.48 | 2026-12-13 | Importing from another system (platform spec 0.55): the Access Steward imports a CRO's export; J12, Northbridge's export of three monitors, one stopped by a grant not yet mapped until a second Access Steward approves its mapping; the seed holds the outside system, its mapping and the export. |
| 0.49 | 2026-12-13 | Who left (platform spec 0.56): an import asks for confirmation before treating more than half of its system's last import as gone; J13, a CRO's data manager missing from its later export, whose holding Kai ends at once; the seed holds Meridian's earlier import and the holdings granted from it, and its later export. |
| 0.50 | 2026-12-13 | Next steps (platform spec 0.57): J14, Chloé taking SC-004 from triage to a submission sent for review, each step offered by the one before. J1, J2 and J3 now say which next steps are offered and to whom; work that falls to another persona reaches their To do. |
| 0.51 | 2026-12-14 | Next steps (platform spec 0.58): J14's last step says where the submission went, Handed on to Dev Raman, the reviewer Chloé named, and why it is not hers (rule 5). New J15: Sam Whitfield adds a patient and is offered Add Visit to them, while types that come only through methods are not offered. |
| 0.52 | 2026-12-15 | Every object's identifier, such as SC-003, is the platform's identifier property (platform spec 0.59), no longer one of this domain's terms; identifiers and their prefixes are unchanged. |
| 0.53 | 2026-12-18 | The world names Medidata's brand (platform spec 0.66), so it keeps Medidata's green and logo while the platform's own brand is Tapestry's. |
| 0.54 | 2026-12-18 | Design and Plan is part of Clinical Development, as it was always meant to be, not a work domain of its own. Its types move into Clinical Development, the roles that worked in both now work in Clinical Development, and every Clinical Development role sees its entry types, opportunities and programs. The Portfolio Strategist works in Clinical Development and Scientific Innovation. |
| 0.55 | 2026-12-20 | Namespace `https://w3id.org/tapestry-platform/life-sciences#` and seed data under `https://example.org/tapestry-data/` (platform spec 0.73); the ontology files are titled "Life sciences …"; the example compounds are numbered CMP-, not LSH-. |
| 0.56 | 2026-12-20 | The world carries its own look in place of naming a brand (platform spec 0.74): Medidata LS&H Ecosystem, Medidata's wordmark and its white copy, Medidata green, Inter, PatternFly's corners, the default density and translucent surfaces. |
| 0.57 | 2026-12-21 | The world's namespaces follow the platform's name, Pablo: `https://w3id.org/pablo-platform/life-sciences#` and its terms and shapes. Applies to platform spec 0.78. |
| 0.58 | 2026-12-23 | Problem classes (section 6; platform spec 0.85): each method's steps, as the answer key, and the marks the ontology needs for them: Randomize, Unblind patient, Lock study and Submit irreversible; the judgments of seriousness, expectedness, causality, severity and a CAPA's outcome the person's; nine reasons; and the three verifications and Release batch attested. Not yet built. |
| 0.59 | 2026-12-24 | Problem classes (section 6; platform spec 0.87): the ontology carries the marks, a reason as `p:isReason`, and five methods are marked as handing over (`p:handsOver`): Report to safety, Send protocol for review, Send for review, Start investigation and Assign CAPA. Four rows corrected to what the rules give: Run trial simulation's rates are its skill's proposal, Flag duplicate produces a draft to judge, Consent's record is a value, and Record adverse event's account is Missing facts by rule, Hard to put in fields only where a model sees it so. |
| 0.60 | 2026-12-26 | Signed methods run under the platform's notary practice (section 6; platform spec 0.90). Approve protocol's meaning added to the table, which had left it out. |
| 0.61 | 2026-12-26 | Approve protocol needs two signatures, a Clinical Data Manager's and then a Clinical Scientist's, under a variant of the notary practice, Protocol approval (section 6; platform spec 0.91). |
| 0.62 | 2026-12-27 | To do settings name the main actions (platform spec 0.93), and the tasks that are not: Record missed visit, Re-query, Confirm signal and Refute signal. |
| 0.63 | 2026-12-27 | Briefings (section 6; platform spec 0.95): Study for the Clinical Data Manager and for the Clinical Operations Lead, with what each shows for ST-01 as their answer key. Two open questions: enrollment for a role that reaches no patients, and which briefings come next. |
| 0.64 | 2026-12-27 | The two Study briefings, built (section 6; platform spec 0.96). A study records its reported enrollment, a total with its date and no personal health data, through a new method, Report enrollment, run by the Clinical Data Manager, so the Clinical Operations Lead's overview can say how far enrollment is. |
| 0.65 | 2026-12-28 | Briefings (section 6; platform spec 0.97): three examples of the reference briefings that every type but Study takes, as part of the answer key. |
| 0.66 | 2026-12-29 | Starting a protocol (section 3.9; platform spec 0.104): upload and digitize, or create from a template or from scratch, in the protocol authoring tool, which is not connected yet. Three sample protocol templates, and a sample synopsis to upload. |
| 0.67 | 2026-12-30 | Submission deadlines (sections 4.1 and 6; platform spec 0.106): a submission no longer holds a deadline state, which was set to on track once and never changed. Due soon and overdue come from its due date, for the metric too. A deadline ends when the submission is submitted, or the visit completed or missed. |
