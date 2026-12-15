package local.lml.player;

import java.util.*;

// Keep the original sequence so switching shuffle off never changes the current song.
final class PlayOrder {

  final List<String> base = new ArrayList<>(), queue = new ArrayList<>();

  int start(List<String> ids, int index, boolean shuffle, List<String> pending) {
    base.clear();
    base.addAll(new LinkedHashSet<>(ids));
    String current = ids.get(index);
    if (
      shuffle && pending != null && pending.size() == base.size() && new HashSet<>(pending).containsAll(base)
    ) {
      queue.clear();
      queue.addAll(pending);
      return queue.indexOf(current);
    }
    return switchMode(current, shuffle);
  }

  int switchMode(String current, boolean shuffle) {
    queue.clear();
    queue.addAll(base);
    if (shuffle) {
      queue.remove(current);
      Collections.shuffle(queue);
      queue.add(0, current);
    }
    return queue.indexOf(current);
  }

  void retain(Set<String> ids) {
    base.retainAll(ids);
    queue.retainAll(ids);
  }
}
