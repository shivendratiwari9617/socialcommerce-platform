import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Post } from '../../database/entities/post.entity';

/**
 * Processes 'posts' queue jobs:
 * - distribute-feed: update feed_score for newly created posts
 */
@Processor('posts')
export class PostsFeedProcessor extends WorkerHost {
  private readonly logger = new Logger(PostsFeedProcessor.name);

  constructor(
    @InjectRepository(Post) private readonly postRepo: Repository<Post>,
  ) {
    super();
  }

  async process(job: Job) {
    try {
      switch (job.name) {
        case 'distribute-feed': {
          const { postId } = job.data;
          const post = await this.postRepo.findOne({ where: { id: postId } });
          if (!post) return;
          // Recalculate feed score
          const score = post.likesCount * 0.4 + post.commentsCount * 0.3 + post.viewsCount * 0.001;
          await this.postRepo.update({ id: postId }, { feedScore: score });
          break;
        }
        default:
          this.logger.warn(`Unknown posts job: ${job.name}`);
      }
    } catch (err) {
      this.logger.error(`Post job failed: ${job.name}`, err);
      throw err;
    }
  }
}
