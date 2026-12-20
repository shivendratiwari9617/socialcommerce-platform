import { AuditLog } from './audit-log.entity';
import { User } from './user.entity';
import { Post, PostMedia, Hashtag, PostHashtag } from './post.entity';
import { Follow, Connection, Like, Comment, CommentLike, Save, Share } from './social.entity';
import { Story, StoryView, StoryLike } from './story.entity';
import { Conversation, ConversationParticipant, Message, Call } from './messaging.entity';
import { Notification } from './notification.entity';
import { Block, Mute, Report } from './moderation.entity';
import {
  BusinessProfile,
  Product,
  Booking,
  Order,
  Transaction,
} from './commerce.entity';
import { AnalyticsEvent } from './analytics.entity';
import { AuthToken } from './auth-token.entity';
import { Subscription } from './subscription.entity';
import { ScheduledPost } from './scheduled-post.entity';
import { AdWallet, AdCampaign, AdImpression, AdHide } from './ads.entity';
import { InsightApiKey, InsightSubscription } from './insights.entity';
import { LoyaltyAccount, LoyaltyEvent, AffiliateLink, AffiliateCommission } from './growth.entity';
import { IdempotencyKey } from './idempotency.entity';
import { FeatureFlag } from './feature-flag.entity';
import { SupportTicket, SupportMessage } from './support.entity';

export const entities = [
  AuditLog,
  AuthToken,
  Subscription,
  ScheduledPost,
  AdWallet,
  AdCampaign,
  AdImpression,
  AdHide,
  InsightApiKey,
  InsightSubscription,
  LoyaltyAccount,
  LoyaltyEvent,
  AffiliateLink,
  AffiliateCommission,
  IdempotencyKey,
  FeatureFlag,
  SupportTicket,
  SupportMessage,
  User,
  Post,
  PostMedia,
  Hashtag,
  PostHashtag,
  Follow,
  Connection,
  Like,
  Comment,
  CommentLike,
  Save,
  Share,
  Story,
  StoryView,
  StoryLike,
  Conversation,
  ConversationParticipant,
  Message,
  Call,
  Notification,
  Block,
  Mute,
  Report,
  BusinessProfile,
  Product,
  Booking,
  Order,
  Transaction,
  AnalyticsEvent,
];

export {
  AuditLog,
  User,
  Post,
  PostMedia,
  Hashtag,
  PostHashtag,
  Follow,
  Connection,
  Like,
  Comment,
  CommentLike,
  Save,
  Share,
  Story,
  StoryView,
  StoryLike,
  Conversation,
  ConversationParticipant,
  Message,
  Call,
  Notification,
  Block,
  Mute,
  Report,
  BusinessProfile,
  Product,
  Booking,
  Order,
  Transaction,
  AnalyticsEvent,
};
