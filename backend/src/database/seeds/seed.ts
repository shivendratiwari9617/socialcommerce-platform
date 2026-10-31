/**
 * Seed script — generates 1,000 realistic users, 5,000 posts,
 * 500 businesses, and 2,000 transactions (as required by the spec).
 *
 * Usage: docker compose exec backend npm run seed
 */
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { faker } from '@faker-js/faker';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import { config } from 'dotenv';

config();

const AppDataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  entities: [`${__dirname}/../entities/*.entity{.ts,.js}`],
  synchronize: true,
  logging: false,
});

async function seed() {
  await AppDataSource.initialize();
  console.log('Connected to database. Starting seed...');

  const queryRunner = AppDataSource.createQueryRunner();
  await queryRunner.connect();

  try {
    // ── Clean existing data ──────────────────────────────────────────
    await queryRunner.query(`SET session_replication_role = 'replica'`); // disable FK checks
    const tables = [
      'analytics_events', 'transactions', 'orders', 'bookings', 'products',
      'business_profiles', 'reports', 'mutes', 'blocks', 'notifications',
      'messages', 'conversation_participants', 'conversations',
      'story_views', 'stories', 'shares', 'saves', 'comment_likes',
      'comments', 'likes', 'follows', 'post_hashtags', 'hashtags',
      'post_media', 'posts', 'audit_logs', 'users',
    ];
    for (const table of tables) {
      await queryRunner.query(`TRUNCATE TABLE "${table}" CASCADE`);
    }
    await queryRunner.query(`SET session_replication_role = 'origin'`);
    console.log('Cleared existing data.');

    const passwordHash = await bcrypt.hash('Password123!', 12);

    // ── 1. Seed 1,000 users ──────────────────────────────────────────
    console.log('Seeding 1,000 users...');
    const users: any[] = [];
    const profileTypes = ['personal', 'creator', 'business'];
    const now = new Date();

    for (let i = 0; i < 1000; i++) {
      const firstName = faker.person.firstName();
      const lastName = faker.person.lastName();
      const username = faker.internet.userName({ firstName, lastName }).toLowerCase().slice(0, 30) + i;
      const email = `user${i}@${faker.internet.domainName()}`;
      const profileType = profileTypes[i % 3];

      users.push({
        id: uuidv4(),
        email,
        username,
        passwordHash: passwordHash,
        displayName: `${firstName} ${lastName}`,
        firstName,
        lastName,
        profileType,
        role: i === 0 ? 'admin' : i < 5 ? 'moderator' : 'user',
        status: 'active',
        emailVerified: true,
        isPrivate: faker.datatype.boolean({ probability: 0.15 }),
        bio: faker.lorem.sentence(),
        location: faker.location.city(),
        websiteUrl: faker.datatype.boolean({ probability: 0.3 }) ? faker.internet.url() : null,
        followersCount: 0,
        followingCount: 0,
        postsCount: 0,
        createdAt: faker.date.between({ from: new Date('2024-01-01'), to: now }),
        updatedAt: now,
        createdBy: null,
        updatedBy: null,
        deletedAt: null,
        version: 1,
      });
    }

    for (let i = 0; i < users.length; i += 100) {
      const batch = users.slice(i, i + 100);
      await queryRunner.manager
        .createQueryBuilder()
        .insert()
        .into('users')
        .values(batch)
        .execute();
    }
    console.log(`  ✓ ${users.length} users created`);

    // ── 2. Seed follows (avg ~20 per user) ──────────────────────────
    console.log('Seeding follows...');
    const follows: any[] = [];
    const followPairs = new Set<string>();
    for (const user of users) {
      const numFollowing = faker.number.int({ min: 5, max: 50 });
      const shuffled = [...users].sort(() => Math.random() - 0.5).slice(0, numFollowing);
      for (const target of shuffled) {
        if (target.id !== user.id) {
          const key = `${user.id}:${target.id}`;
          if (!followPairs.has(key)) {
            followPairs.add(key);
            follows.push({
              id: uuidv4(),
              followerId: user.id,
              followingId: target.id,
              isAccepted: true,
              createdAt: faker.date.recent({ days: 180 }),
              updatedAt: now,
              createdBy: user.id,
              updatedBy: null,
              deletedAt: null,
              version: 1,
            });
          }
        }
      }
    }
    for (let i = 0; i < follows.length; i += 500) {
      await queryRunner.manager
        .createQueryBuilder()
        .insert()
        .into('follows')
        .values(follows.slice(i, i + 500))
        .execute();
    }
    console.log(`  ✓ ${follows.length} follow relationships created`);

    // Update follower/following counts
    await queryRunner.query(`
      UPDATE users u
      SET followers_count = (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id AND f.deleted_at IS NULL),
          following_count = (SELECT COUNT(*) FROM follows f WHERE f.follower_id = u.id AND f.deleted_at IS NULL)
    `);

    // ── 3. Seed hashtags ────────────────────────────────────────────
    const hashtagNames = ['photography', 'food', 'travel', 'fitness', 'fashion', 'art',
      'music', 'tech', 'business', 'lifestyle', 'nature', 'beauty', 'sports',
      'cooking', 'movies', 'books', 'yoga', 'coffee', 'pets', 'design'];
    const hashtags: any[] = hashtagNames.map(name => ({
      id: uuidv4(),
      name,
      postsCount: 0,
      createdAt: now,
      updatedAt: now,
      createdBy: null,
      updatedBy: null,
      deletedAt: null,
      version: 1,
    }));
    await queryRunner.manager.createQueryBuilder().insert().into('hashtags').values(hashtags).execute();

    // ── 4. Seed 5,000 posts ─────────────────────────────────────────
    console.log('Seeding 5,000 posts...');
    const postTypes = ['text', 'photo', 'video', 'carousel'];
    const posts: any[] = [];
    const postHashtagRows: any[] = [];

    for (let i = 0; i < 5000; i++) {
      const user = users[i % users.length];
      const type = postTypes[i % postTypes.length];
      const postId = uuidv4();

      posts.push({
        id: postId,
        userId: user.id,
        type,
        caption: faker.lorem.sentences(faker.number.int({ min: 1, max: 3 })),
        visibility: faker.helpers.arrayElement(['public', 'public', 'public', 'followers']),
        location: faker.datatype.boolean({ probability: 0.4 }) ? faker.location.city() : null,
        likesCount: faker.number.int({ min: 0, max: 2000 }),
        commentsCount: faker.number.int({ min: 0, max: 200 }),
        sharesCount: faker.number.int({ min: 0, max: 100 }),
        savesCount: faker.number.int({ min: 0, max: 100 }),
        viewsCount: faker.number.int({ min: 0, max: 50000 }),
        feedScore: Math.random() * 100,
        isPinned: false,
        commentsEnabled: true,
        productId: null,
        createdAt: faker.date.between({ from: new Date('2024-06-01'), to: now }),
        updatedAt: now,
        createdBy: user.id,
        updatedBy: null,
        deletedAt: null,
        version: 1,
      });

      // Tag posts with 1-3 random hashtags
      const numTags = faker.number.int({ min: 1, max: 3 });
      const shuffledTags = [...hashtags].sort(() => Math.random() - 0.5).slice(0, numTags);
      for (const tag of shuffledTags) {
        postHashtagRows.push({ postId: postId, hashtagId: tag.id, createdAt: now });
      }
    }

    for (let i = 0; i < posts.length; i += 500) {
      await queryRunner.manager
        .createQueryBuilder()
        .insert()
        .into('posts')
        .values(posts.slice(i, i + 500))
        .execute();
    }
    for (let i = 0; i < postHashtagRows.length; i += 500) {
      await queryRunner.manager
        .createQueryBuilder()
        .insert()
        .into('post_hashtags')
        .values(postHashtagRows.slice(i, i + 500))
        .orIgnore()
        .execute();
    }
    console.log(`  ✓ ${posts.length} posts created`);

    // Update posts_count on users
    await queryRunner.query(`
      UPDATE users u SET posts_count = (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id AND p.deleted_at IS NULL)
    `);

    // ── 5. Seed 500 business profiles ──────────────────────────────
    console.log('Seeding 500 business profiles...');
    const businessUsers = users.filter(u => u.profileType === 'business').slice(0, 500);
    const categories = ['retail','food_beverage','fashion','beauty','fitness','education','services','art_craft','technology','other'];
    const businesses: any[] = [];

    for (const u of businessUsers) {
      businesses.push({
        id: uuidv4(),
        userId: u.id,
        businessName: faker.company.name(),
        category: faker.helpers.arrayElement(categories),
        description: faker.lorem.paragraph(),
        isVerified: faker.datatype.boolean({ probability: 0.3 }),
        isSubscriptionActive: faker.datatype.boolean({ probability: 0.6 }),
        productsCount: 0,
        totalOrders: 0,
        city: faker.location.city(),
        country: faker.location.country(),
        createdAt: faker.date.recent({ days: 365 }),
        updatedAt: now,
        createdBy: u.id,
        updatedBy: null,
        deletedAt: null,
        version: 1,
      });
    }
    for (let i = 0; i < businesses.length; i += 100) {
      await queryRunner.manager
        .createQueryBuilder()
        .insert()
        .into('business_profiles')
        .values(businesses.slice(i, i + 100))
        .execute();
    }
    console.log(`  ✓ ${businesses.length} business profiles created`);

    // ── 6. Seed products (3-5 per business) ─────────────────────────
    console.log('Seeding products...');
    const products: any[] = [];
    for (const biz of businesses) {
      const count = faker.number.int({ min: 3, max: 5 });
      for (let j = 0; j < count; j++) {
        products.push({
          id: uuidv4(),
          businessId: biz.id,
          name: faker.commerce.productName(),
          description: faker.commerce.productDescription(),
          type: faker.helpers.arrayElement(['physical', 'digital', 'service']),
          status: 'active',
          price: parseFloat(faker.commerce.price({ min: 5, max: 500 })),
          currency: 'USD',
          stockQuantity: faker.number.int({ min: 0, max: 100 }),
          images: [],
          tags: faker.helpers.arrayElements(['trending', 'sale', 'new', 'featured'], 2),
          viewsCount: faker.number.int({ min: 0, max: 5000 }),
          ordersCount: faker.number.int({ min: 0, max: 100 }),
          createdAt: faker.date.recent({ days: 365 }),
          updatedAt: now,
          createdBy: biz.userId,
          updatedBy: null,
          deletedAt: null,
          version: 1,
        });
      }
    }
    for (let i = 0; i < products.length; i += 500) {
      await queryRunner.manager
        .createQueryBuilder()
        .insert()
        .into('products')
        .values(products.slice(i, i + 500))
        .execute();
    }
    console.log(`  ✓ ${products.length} products created`);

    // Update products_count on businesses
    await queryRunner.query(`
      UPDATE business_profiles b SET products_count = (SELECT COUNT(*) FROM products p WHERE p.business_id = b.id AND p.deleted_at IS NULL)
    `);

    // ── 7. Seed 2,000 orders/transactions ───────────────────────────
    console.log('Seeding 2,000 orders and transactions...');
    const orders: any[] = [];
    const transactions: any[] = [];
    const personalUsers = users.filter(u => u.profileType === 'personal');

    for (let i = 0; i < 2000; i++) {
      const customer = faker.helpers.arrayElement(personalUsers);
      const biz = faker.helpers.arrayElement(businesses);
      const product = faker.helpers.arrayElement(products.filter(p => p.businessId === biz.id) || [products[0]]);
      const qty = faker.number.int({ min: 1, max: 3 });
      const subtotal = parseFloat(product.price) * qty;
      const orderId = uuidv4();

      orders.push({
        id: orderId,
        customerId: customer.id,
        businessId: biz.id,
        status: faker.helpers.arrayElement(['paid', 'paid', 'delivered', 'cancelled', 'processing']),
        subtotal,
        totalAmount: subtotal,
        currency: 'USD',
        items: JSON.stringify([{ productId: product.id, name: product.name, price: product.price, quantity: qty }]),
        createdAt: faker.date.between({ from: new Date('2024-06-01'), to: now }),
        updatedAt: now,
        createdBy: customer.id,
        updatedBy: null,
        deletedAt: null,
        version: 1,
      });

      transactions.push({
        id: uuidv4(),
        userId: customer.id,
        orderId: orderId,
        bookingId: null,
        type: 'payment',
        amount: subtotal,
        currency: 'USD',
        status: 'succeeded',
        stripePaymentIntentId: `pi_test_${uuidv4().replace(/-/g, '')}`,
        createdAt: faker.date.between({ from: new Date('2024-06-01'), to: now }),
        updatedAt: now,
        createdBy: customer.id,
        updatedBy: null,
        deletedAt: null,
        version: 1,
      });
    }

    for (let i = 0; i < orders.length; i += 200) {
      await queryRunner.manager
        .createQueryBuilder()
        .insert()
        .into('orders')
        .values(orders.slice(i, i + 200))
        .execute();
    }
    for (let i = 0; i < transactions.length; i += 200) {
      await queryRunner.manager
        .createQueryBuilder()
        .insert()
        .into('transactions')
        .values(transactions.slice(i, i + 200))
        .execute();
    }
    console.log(`  ✓ ${orders.length} orders and ${transactions.length} transactions created`);

    // Update total_orders on businesses
    await queryRunner.query(`
      UPDATE business_profiles b SET total_orders = (SELECT COUNT(*) FROM orders o WHERE o.business_id = b.id AND o.deleted_at IS NULL)
    `);

    // ── 8. Seed notifications ────────────────────────────────────────
    const notifTypes = ['like', 'comment', 'follow', 'mention'];
    const notifications: any[] = [];
    for (let i = 0; i < 3000; i++) {
      const recipient = users[i % users.length];
      const actor = users[(i + 1) % users.length];
      notifications.push({
        id: uuidv4(),
        recipientId: recipient.id,
        actorId: actor.id,
        type: faker.helpers.arrayElement(notifTypes),
        message: faker.lorem.sentence(),
        entityType: 'post',
        entityId: posts[i % posts.length].id,
        isRead: faker.datatype.boolean({ probability: 0.6 }),
        readAt: null,
        createdAt: faker.date.recent({ days: 30 }),
        updatedAt: now,
        createdBy: actor.id,
        updatedBy: null,
        deletedAt: null,
        version: 1,
      });
    }
    for (let i = 0; i < notifications.length; i += 500) {
      await queryRunner.manager
        .createQueryBuilder()
        .insert()
        .into('notifications')
        .values(notifications.slice(i, i + 500))
        .execute();
    }
    console.log(`  ✓ ${notifications.length} notifications created`);

    console.log('\n✅ Seed complete!');
    console.log('─'.repeat(50));
    console.log(`Users:          ${users.length}`);
    console.log(`Follows:        ${follows.length}`);
    console.log(`Posts:          ${posts.length}`);
    console.log(`Business:       ${businesses.length}`);
    console.log(`Products:       ${products.length}`);
    console.log(`Orders:         ${orders.length}`);
    console.log(`Transactions:   ${transactions.length}`);
    console.log(`Notifications:  ${notifications.length}`);
    console.log('─'.repeat(50));
    console.log('\nTest admin credentials:');
    console.log('  email:    user0@example.com (first user in seed)');
    console.log('  password: Password123!');

  } catch (err) {
    console.error('Seed failed:', err);
    process.exit(1);
  } finally {
    await queryRunner.release();
    await AppDataSource.destroy();
  }
}

seed();
