CC       ?= gcc
CFLAGS   ?= -std=c11 -O2 -Wall -Wextra -pedantic
TARGET    = triage

.PHONY: all run test clean

all: $(TARGET)

$(TARGET): hospital_triage.c
	$(CC) $(CFLAGS) hospital_triage.c -o $(TARGET)

run: $(TARGET)
	./$(TARGET)

test: $(TARGET)
	./$(TARGET) --self-test

clean:
	rm -f $(TARGET) $(TARGET).exe
