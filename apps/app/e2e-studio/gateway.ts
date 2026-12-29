import { LIFE_SCIENCES } from '@pablo/template-life-sciences';
import { STUDIO } from '@pablo/template-studio';
import type { AskingModel, AskingReply, AskingRequest } from '@pablo/core/gateway/asking';
import { createGatewayServer } from '@pablo/core/gateway/http';
import { checkWorldDescription, compiledWorld, withTemplate } from '@pablo/core/gateway/node';
import { Worlds } from '@pablo/core/gateway/worlds';
import type { VerdictModel, VerdictRequest, WordedVerdict } from '@pablo/core/gateway/verdict';
import type { BriefingModel, BriefingRequest, WrittenBriefing } from '@pablo/core/gateway/briefingModel';
import { busyClaimsDescription, claimsDescription } from '@pablo/core/test/claimsDescription';
import { fraudDescription } from '@pablo/core/test/fraudDescription';

/**
 * The gateway the Studio's browser journeys run against (spec/domain-studio.md, 4. Journeys): the Studio as the platform
 * builds it, in development mode, with nothing kept between runs. Only the guides' model is a stand-in. Shaping a domain
 * model, it asks two questions and then proposes the claims area, quoting the person's own answers, or the fraud area for
 * a domain model named Fraud. Shaping joins, it asks one question and proposes the claim as one thing in both, with the
 * adjuster seeing referrals. Given a document, it drafts the fraud area in one go, citing pages, with three parts assumed.
 * It reads only the conversation and records it is given, so the gateway's record is all that carries a conversation
 * across a reload.
 */
class GuideStandIn implements AskingModel {
  readonly model = 'guide-stand-in';
  readonly readsDocuments = true;
  async next(request: AskingRequest): Promise<AskingReply> {
    const answers = request.turns.filter((t) => t.speaker === 'person').map((t) => t.text);
    if (request.given && 'document' in request.given) return this.fromDocument(request);
    if (request.inputs.some((i) => i.name === 'joins')) {
      if (answers.length === 0) return { question: 'Is a claim in claims handling the same claim that fraud refers to?', why: 'What is one thing in both is joined first.', model: this.model };
      const joins = {
        same: [{ first: { domain: 'Claims', type: 'Claim' }, second: { domain: 'Fraud', type: 'Claim' }, source: answers[0] }],
        widens: [{ role: 'Adjuster', worksIn: ['Fraud'], reaches: ['Referral'] }],
      };
      return {
        values: [{ name: 'joins', value: JSON.stringify({ world: { name: 'claims-operation', label: 'Claims operation', purpose: 'Claims and the fraud they sometimes hide.' }, joins }), quotes: answers }],
        reasoning: 'A claim is one thing in both, and adjusters see the referrals raised on them.',
        model: this.model,
      };
    }
    if (answers.length === 0) return { question: 'What does your team keep track of?', why: 'The things come first.', model: this.model };
    if (answers.length === 1) return { question: 'Which stages does a claim pass through, from first to last?', why: 'So the application can move each claim on.', model: this.model };
    // The parts it drew from the person's answers cite them as their sources.
    const description = request.records[0]?.includes('Fraud') ? fraudDescription() : claimsDescription();
    description.types[0].source = answers[0];
    description.types[1].source = answers[1];
    return {
      values: [{ name: 'description', value: JSON.stringify(description), quotes: answers }],
      reasoning: 'Policies and the claims made under them, each claim moving from open to closed.',
      model: this.model,
    };
  }

  /**
   * Drafting from a document (S4): the fraud area, each part citing a page, but for three it assumes: the referral's
   * closed exit, an example referral and the investigator. A change is cited from the person's sentence.
   */
  private fromDocument(request: AskingRequest): AskingReply {
    const d = fraudDescription();
    d.world.source = 'Page 1: We look into referrals of suspicious claims.';
    d.types[0].source = 'Page 1: Each referral concerns one claim.';
    d.relationships![0].source = 'Page 1: Each referral concerns one claim.';
    d.methods![0].source = 'Page 2: An investigator opens the investigation.';
    d.roles[0].source = 'Page 2: An investigator opens the investigation.';
    d.examples![0].source = 'Page 2: The third water claim this year.';
    const assumptions = [
      { part: 'type Referral', assumed: 'A referral can end early once it is closed.' },
      { part: 'example REF-1', assumed: 'An example referral, invented.' },
      { part: 'person Inès Okoro', assumed: 'Inès Okoro investigates referrals.' },
    ];
    if (request.change?.part === 'type:Referral') d.types[1].source = request.change.sentence;
    return {
      values: [{ name: 'description', value: JSON.stringify(d), quotes: [] }],
      reasoning: 'Your note describes referrals and their investigation; three parts it does not say are marked.',
      assumptions: assumptions.filter((a) => !request.change || !a.part.startsWith('type')),
      model: this.model,
    };
  }
}

/**
 * A verdict's model, for the life sciences world served beside the Studio: it words the rules' verdict from the figures it is
 * given, after long enough to see that the rules' stands meanwhile. For a product it gives a number of its own, which never passes.
 */
const verdictStandIn: VerdictModel = {
  model: 'verdict-stand-in',
  async word({ facts }: VerdictRequest): Promise<WordedVerdict> {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    if (facts.about.type === 'Product') return { sentence: 'There are 4321 things to look at.', model: this.model };
    const where = facts.figures.find((f) => f.name === 'Where is the unverified data?')!;
    return { sentence: `Start with ${where.parts![0].name}: it holds ${where.parts![0].count} of the ${where.count} data records still unverified, and visits are overdue there too.`, model: this.model };
  },
};

/**
 * A model that drafts how a role is briefed, for the same world: from the material it is given, after long enough to be set
 * aside meanwhile. One of its questions names a type it was not given, each time, so what does not pass is seen left out.
 */
const briefingStandIn: BriefingModel = {
  model: 'briefing-stand-in',
  async write({ material, change }: BriefingRequest): Promise<WrittenBriefing> {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    if (change) return { guidance: '', questions: [{ ...change.question, label: 'Where is it going wrong?', why: `Changed since: ${change.said}` }], model: this.model };
    const visits = material.types.find((t) => t.name === 'Visit')!;
    const question = { tier: 'shape' as const, label: 'Are the visits happening?', comment: 'Visits, by status.', why: 'A site falls behind on visits first.', reading: 'spread' as const, type: visits.name, along: visits.ways[0].path, spreadBy: visits.spreads[0].path };
    return { guidance: `Lead with what the ${material.role.label} can act on today.`, questions: [question, { ...question, label: 'How are the unicorns?', type: 'Unicorn' }], model: this.model };
  },
};

const port = Number(process.env.STUDIO_GATEWAY_PORT ?? 8797);
const studio = withTemplate(STUDIO, [], { askingModel: new GuideStandIn(), checkWorld: checkWorldDescription });
const worlds = new Worlds({ name: STUDIO.world, gateway: studio });
worlds.serve(LIFE_SCIENCES.world, withTemplate(LIFE_SCIENCES, [], { verdictModel: verdictStandIn, briefingModel: briefingStandIn }));
// A world compiled from its description alone, so what its overviews say follows from it (platform spec 3.3).
const described = busyClaimsDescription();
worlds.serve('described', (await compiledWorld({ ...described, world: { ...described.world, name: 'described' } })).gateway);
const server = createGatewayServer(worlds, { developmentMode: true });
server.listen(port, () => console.log(`The Studio's journeys' gateway on http://localhost:${port}/worlds/studio/`));
