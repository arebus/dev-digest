import type { RestEndpointMethodTypes } from '@octokit/rest';
import type { CiFailOn, RepoRef, Severity } from '@devdigest/shared';
import type { ChecksRepository } from './repository.js';
import { conclusionFor } from './helpers.js';
import { CHECK_NAME } from './constants.js';

type CreateCheckParams = RestEndpointMethodTypes['checks']['create']['parameters'];

export interface CheckPublisher {
  createCheckRun(params: CreateCheckParams): Promise<{ id: number }>;
}

export class ChecksService {
  constructor(
    private readonly repo: ChecksRepository,
    private readonly github: () => Promise<CheckPublisher>,
  ) {}

  async publish(
    workspaceId: string,
    runId: string,
    repo: RepoRef,
    headSha: string,
    severities: Severity[],
    failOn: CiFailOn,
  ): Promise<number> {
    const params: CreateCheckParams = {
      owner: repo.owner,
      repo: repo.name,
      name: CHECK_NAME,
      head_sha: headSha,
      status: 'completed',
      conclusion: conclusionFor(severities, failOn),
      output: { title: CHECK_NAME, summary: `${severities.length} finding(s)` },
    };
    const { id } = await (await this.github()).createCheckRun(params);
    await this.repo.saveCheckRunId(workspaceId, runId, id);
    return id;
  }
}
