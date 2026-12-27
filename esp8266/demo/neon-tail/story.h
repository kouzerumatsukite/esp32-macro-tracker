// What main.c has to know about this demo.
#define DEMO_NAME "Neon Tail"
#define DEMO_MS 97000u                                  // then it begins again
#define DEMO_LED(s) ((s).since[HIT_KICK] < 60u)
#define SOUND_US 1000u                                  // a piece of sound takes less than this
