import { STUDIO } from '@tapestry/template-studio';
import type { AskingModel, AskingReply, AskingRequest } from '@tapestry/core/gateway/asking';
import { createGatewayServer } from '@tapestry/core/gateway/http';
import { checkWorldDescription, withTemplate } from '@tapestry/core/gateway/node';
import { Worlds } from '@tapestry/core/gateway/worlds';
import { claimsDescription } from '@tapestry/core/test/claimsDescription';

/**
 * The gateway the Studio's browser journeys run against (spec/domain-studio.md, 4. Journeys): the Studio as the platform
 * builds it, in development mode, with nothing kept between runs. Only the guide's model is a stand-in: it asks two
 * questions and then proposes the claims world, quoting the person's own answers. It reads only the conversation it is
 * given, so the gateway's record is all that carries a conversation across a reload.
 */
class GuideStandIn implements AskingModel {
  readonly model = 'guide-stand-in';
  async next(request: AskingRequest): Promise<AskingReply> {
    const answers = request.turns.filter((t) => t.speaker === 'person').map((t) => t.text);
    if (answers.length === 0) return { question: 'What does your team keep track of?', why: 'The things come first.', model: this.model };
    if (answers.length === 1) return { question: 'Which stages does a claim pass through, from first to last?', why: 'So the application can move each claim on.', model: this.model };
    // The parts it drew from the person's answers cite them as their sources.
    const description = claimsDescription();
    description.types[0].source = answers[0];
    description.types[1].source = answers[1];
    return {
      values: [{ name: 'description', value: JSON.stringify(description), quotes: answers }],
      reasoning: 'Policies and the claims made under them, each claim moving from open to closed.',
      model: this.model,
    };
  }
}

const port = Number(process.env.STUDIO_GATEWAY_PORT ?? 8797);
const studio = withTemplate(STUDIO, [], { askingModel: new GuideStandIn(), checkWorld: checkWorldDescription });
const server = createGatewayServer(new Worlds({ name: STUDIO.world, gateway: studio }), { developmentMode: true });
server.listen(port, () => console.log(`The Studio's journeys' gateway on http://localhost:${port}/worlds/studio/`));
