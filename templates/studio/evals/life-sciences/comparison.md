# Life Sciences: the comparison

The hand-written world compared with its restatement in the description form, combined and compiled, part by part. Written by the restatement test; do not edit by hand.

| Part | In the original | Held | Not held |
|---|---:|---:|---:|
| Types | 46 | 46 | 0 |
| Properties | 96 | 96 | 0 |
| State values | 226 | 226 | 0 |
| Relationships | 57 | 46 | 11 |
| Methods | 48 | 35 | 13 |
| Roles' reach | 580 | 580 | 0 |

## Relationships not held

- Assessment specified in Protocol
- Intervention specified in Protocol
- Objective specified in Protocol
- Planned Visit specified in Protocol
- Population specified in Protocol
- Quality Event raised on Batch
- Signal concerns Product
- Site Selection is used in Study Scenario
- Study Concept informs Study
- Study tests Formulation
- Target Product Profile is the aim of Program

## Methods not held

- Amend protocol on Protocol
- Flag duplicate on Safety Case
- Generate analogs on Compound
- Generate narrative on Safety Case
- Open quality event on Batch
- Prepare expedited report on Safety Case
- Raise query on Data Record
- Record CAPA outcome on CAPA
- Record adverse event on Patient
- Record data on Visit
- Run signal detection on Product
- Run simulation on Compound
- Run trial simulation on Study Scenario

## What the form cannot hold

Each part of the original the description form has no place for, and so left out of the restatement.

- Type Data Point: the platform's own type, placed in Clinical Development; the form describes only a world's own types
- Type Dataset Version: the platform's own type, placed in Clinical Development; the form describes only a world's own types
- Type Dataset: the platform's own type, placed in Clinical Development; the form describes only a world's own types
- Medical Inquiry: holds personal data, which the form cannot mark
- Safety Case: property note from the reporter is sensitive, which the form cannot mark
- Safety Case: holds personal data, which the form cannot mark
- Adverse Event: holds personal data, which the form cannot mark
- Data Query: holds personal data, which the form cannot mark
- Data Record: holds personal data, which the form cannot mark
- Visit: holds personal data, which the form cannot mark
- Patient: property assigned arm is sensitive, which the form cannot mark
- Patient: holds personal data, which the form cannot mark
- Relationship tests: also from Study to Formulation; the form names each relationship once, between two types
- Relationship raised on: also from Quality Event to Batch; the form names each relationship once, between two types
- Relationship concerns: also from Signal to Product; the form names each relationship once, between two types
- Relationship informs: also from Study Concept to Study; the form names each relationship once, between two types
- Relationship is the aim of: also from Target Product Profile to Program; the form names each relationship once, between two types
- Relationship is used in: also from Site Selection to Study Scenario; the form names each relationship once, between two types
- Relationship specified in: also from Assessment to Protocol; the form names each relationship once, between two types
- Relationship specified in: also from Intervention to Protocol; the form names each relationship once, between two types
- Relationship specified in: also from Objective to Protocol; the form names each relationship once, between two types
- Relationship specified in: also from Planned Visit to Protocol; the form names each relationship once, between two types
- Relationship specified in: also from Population to Protocol; the form names each relationship once, between two types
- Relationship measures: from Assessment to Measure, a type the form does not describe
- Relationship is for: from Dataset to Study, a type the form does not describe
- Relationship is about: from DataPoint to Patient, a type the form does not describe
- Relationship at: from DataPoint to Visit, a type the form does not describe
- Method Amend protocol: creates Protocol, which the form's methods cannot do; they only move states
- Method Amend protocol: moves no state of Protocol, and a method in the form must; not restated
- Method Approve protocol: has an effect of kind DescribedEffect, which the form cannot hold
- Method Approve protocol: is signed, which the form cannot hold; restated as a plain method
- Method Assess: sets Causality to a value its person chooses, which the form cannot hold; a method in the form moves to one value
- Method Assess: input Causality is not a text, number or date, which the form's inputs are
- Method Assign CAPA: creates CAPA, which the form's methods cannot do; they only move states
- Method Assign CAPA: input Owner is not a text, number or date, which the form's inputs are
- Method Close case: needs a rule beyond its states, which the form cannot hold
- Method Close quality event: needs a rule beyond its states, which the form cannot hold
- Method Compare study scenarios: creates Decision, which the form's methods cannot do; they only move states
- Method Compare study scenarios: input Scenario to select is not a text, number or date, which the form's inputs are
- Method Confirm signal: has an effect of kind DescribedEffect, which the form cannot hold
- Method Flag duplicate: has an effect of kind Link, which the form cannot hold
- Method Flag duplicate: moves no state of Safety Case, and a method in the form must; not restated
- Method Generate analogs: creates Compound, which the form's methods cannot do; they only move states
- Method Generate analogs: has an effect of kind DescribedEffect, which the form cannot hold
- Method Generate analogs: moves no state of Compound, and a method in the form must; not restated
- Method Generate narrative: has an effect of kind Drafting, which the form cannot hold
- Method Generate narrative: moves no state of Safety Case, and a method in the form must; not restated
- Method Invalidate result: has an effect of kind DescribedEffect, which the form cannot hold
- Method Lock study: needs a rule beyond its states, which the form cannot hold
- Method Merge duplicate: has an effect of kind DescribedEffect, which the form cannot hold
- Method Merge duplicate: input Target case is not a text, number or date, which the form's inputs are
- Method Merge duplicate: needs a rule beyond its states, which the form cannot hold
- Method Open quality event: creates Quality Event, which the form's methods cannot do; they only move states
- Method Open quality event: moves no state of Batch, and a method in the form must; not restated
- Method Prepare expedited report: creates Submission, which the form's methods cannot do; they only move states
- Method Prepare expedited report: moves no state of Safety Case, and a method in the form must; not restated
- Method Promote to candidate: needs a rule beyond its states, which the form cannot hold
- Method Raise query: creates Data Query, which the form's methods cannot do; they only move states
- Method Raise query: moves no state of Data Record, and a method in the form must; not restated
- Method Randomize: has an effect of kind DescribedEffect, which the form cannot hold
- Method Randomize: needs a rule beyond its states, which the form cannot hold
- Method Reconcile adverse event: needs a rule beyond its states, which the form cannot hold
- Method Record adverse event: creates Adverse Event, which the form's methods cannot do; they only move states
- Method Record adverse event: moves no state of Patient, and a method in the form must; not restated
- Method Record CAPA outcome: sets Status to a value its person chooses, which the form cannot hold; a method in the form moves to one value
- Method Record CAPA outcome: moves Status of Quality Event, a type it does not run on, which the form cannot hold
- Method Record CAPA outcome: moves no state of CAPA, and a method in the form must; not restated
- Method Record data: creates Data Record, which the form's methods cannot do; they only move states
- Method Record data: moves no state of Visit, and a method in the form must; not restated
- Method Release batch: input Reviewer is not a text, number or date, which the form's inputs are
- Method Release batch: needs a rule beyond its states, which the form cannot hold
- Method Report to safety: creates Safety Case, which the form's methods cannot do; they only move states
- Method Run signal detection: has an effect of kind DisproportionalityAnalysis, which the form cannot hold
- Method Run signal detection: moves no state of Product, and a method in the form must; not restated
- Method Run simulation: creates Simulation, which the form's methods cannot do; they only move states
- Method Run simulation: has an effect of kind DescribedEffect, which the form cannot hold
- Method Run simulation: moves no state of Compound, and a method in the form must; not restated
- Method Run trial simulation: has an effect of kind ModelRun, which the form cannot hold
- Method Run trial simulation: moves no state of Study Scenario, and a method in the form must; not restated
- Method Send for review: input Reviewer is not a text, number or date, which the form's inputs are
- Method Send protocol for review: needs a rule beyond its states, which the form cannot hold
- Method Sign experiment: input Signer is not a text, number or date, which the form's inputs are
- Method Sign experiment: is signed, which the form cannot hold; restated as a plain method
- Method Start investigation: input Investigator is not a text, number or date, which the form's inputs are
- Method Submit: moves Workflow of Safety Case, a type it does not run on, which the form cannot hold
- Method Submit: input Approver is not a text, number or date, which the form's inputs are
- Method Submit: is signed, which the form cannot hold; restated as a plain method
- Method Triage: sets Seriousness to a value its person chooses, which the form cannot hold; a method in the form moves to one value
- Method Triage: sets Expectedness to a value its person chooses, which the form cannot hold; a method in the form moves to one value
- Method Triage: input Seriousness is not a text, number or date, which the form's inputs are
- Method Triage: input Expectedness is not a text, number or date, which the form's inputs are
- Method Unblind patient: needs a rule beyond its states, which the form cannot hold
- Method Verify data record: needs a rule beyond its states, which the form cannot hold
- Role Clinical Operations Lead: also works in the platform's Partners, which the form does not describe
- Role CRO Data Manager: also works in the platform's Partners, which the form does not describe
- Roles' maySee: access finer than a role's types, which the form cannot hold
- Roles' scoped: access finer than a role's types, which the form cannot hold
- Role External CRO agent: nobody in the seed holds it; a stand-in person is named for it
- Examples: the seed's objects are not restated; the proof compares structure
- 35 metrics: the form cannot hold them
- 1 measures: the form cannot hold them
- 7 business rules: the form cannot hold them
- 3 skills: the form cannot hold them
- 1 comparisons: the form cannot hold them
- 1 agents: the form cannot hold them
