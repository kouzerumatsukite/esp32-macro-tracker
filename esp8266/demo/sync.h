// What the pictures need to know about the music, noted down for every block of sound.
#pragma once
#include "scenes.h"
void sync_start(Sync *s);
void sync_note(Sync *s, const Player *p);             // after a block has been rendered; s still holds the block before
