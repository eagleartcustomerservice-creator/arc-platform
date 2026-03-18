// Quick startup test
import('./dist/server.js').then(async ({ buildServer }) => {
  try {
    console.log('🧪 Testing server startup...\n');
    const server = await buildServer();
    console.log('\n✅ Server built successfully!');
    console.log('✅ Environment validation passed');
    console.log('✅ All services initialized');
    await server.close();
    console.log('\n🎉 Startup test PASSED\n');
    process.exit(0);
  } catch (error) {
    console.error('\n❌ Startup test FAILED:', error.message);
    process.exit(1);
  }
}).catch(err => {
  console.error('Import error:', err);
  process.exit(1);
});
